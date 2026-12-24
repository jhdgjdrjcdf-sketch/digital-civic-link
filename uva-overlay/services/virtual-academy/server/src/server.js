import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { Server as SocketServer } from 'socket.io';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import { authenticateAccessToken, authorizeVirtualSession, readBearerToken } from './auth.js';
import { createRateLimiter, validateChatMessage, validateMovement } from './validation.js';

const required = ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET', 'LIVEKIT_URL', 'ALLOWED_ORIGINS'];
const missing = required.filter((key) => !process.env[key]?.trim());
if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`);

const origins = process.env.ALLOWED_ORIGINS.split(',').map((value) => value.trim()).filter(Boolean);
if (origins.length === 0 || origins.includes('*')) throw new Error('ALLOWED_ORIGINS must list one or more exact origins; wildcard origins are forbidden');
if (process.env.NODE_ENV === 'production') {
  if (!origins.every((value) => value.startsWith('https://'))) throw new Error('Production ALLOWED_ORIGINS entries must use HTTPS');
  if (!process.env.LIVEKIT_URL.startsWith('wss://')) throw new Error('Production LIVEKIT_URL must use WSS');
}
const app = express();
const server = http.createServer(app);
const io = new SocketServer(server, {
  cors: { origin: origins, methods: ['GET', 'POST'], credentials: true },
  maxHttpBufferSize: 64 * 1024,
  pingInterval: 25000,
  pingTimeout: 20000,
  connectionStateRecovery: { maxDisconnectionDuration: 90_000, skipMiddlewares: false },
});
const roomService = new RoomServiceClient(process.env.LIVEKIT_URL, process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET);
const httpRateLimit = createRateLimiter({ limit: 30, windowMs: 60_000 });
const movementRateLimit = createRateLimiter({ limit: 30, windowMs: 1_000 });
const chatRateLimit = createRateLimiter({ limit: 8, windowMs: 10_000 });
const recentPositions = new Map();
const activeConnections = new Map();

function fail(res, error, scope) {
  const allowedStatuses = new Set([400, 401, 403, 404, 409, 413, 429, 503]);
  const status = allowedStatuses.has(error?.status) ? error.status : 500;
  if (status === 503) return res.status(503).json({ error: 'Service temporarily unavailable' });
  if (status === 500) {
    console.error(JSON.stringify({ level: 'error', scope, name: error?.name || 'Error', code: error?.code || 'INTERNAL_ERROR' }));
    return res.status(500).json({ error: 'Internal server error' });
  }
  return res.status(status).json({ error: error?.message || 'Request rejected' });
}

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  if (process.env.NODE_ENV === 'production') res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});
app.use(cors({ origin(origin, callback) {
  if (!origin || origins.includes(origin)) return callback(null, true);
  return callback(new Error('Origin not allowed'));
}, credentials: true }));
app.use(express.json({ limit: '32kb' }));
app.get('/healthz', (_req, res) => res.json({ ok: true, service: 'virtual-academy-realtime' }));
app.use((error, _req, res, _next) => {
  const status = error?.type === 'entity.too.large' ? 413 : 400;
  res.status(status).json({ error: status === 413 ? 'Request body is too large' : 'Invalid request' });
});

async function getAuthorization(req, sessionId) {
  const auth = req.virtualAuth || await authenticateAccessToken(readBearerToken(req));
  const scope = await authorizeVirtualSession(auth, sessionId);
  return { auth, ...scope };
}

app.post('/api/virtual-academy/courses/:courseId/sessions', async (req, res) => {
  try {
    if (!httpRateLimit(req.ip)) return res.status(429).json({ error: 'Rate limit exceeded' });
    const auth = await authenticateAccessToken(readBearerToken(req));
    const courseId = req.params.courseId;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(courseId)) return res.status(400).json({ error: 'Invalid course id' });
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    if (!title || title.length > 180) return res.status(400).json({ error: 'A title between 1 and 180 characters is required' });
    const [{ data: courseStaff }, { data: manager }, { data: superAdmin }] = await Promise.all([
      auth.supabase.rpc('is_course_staff', { _course_id: courseId, _user_id: auth.user.id }),
      auth.supabase.rpc('has_role', { _role: 'academy_manager', _user_id: auth.user.id }),
      auth.supabase.rpc('has_role', { _role: 'super_admin', _user_id: auth.user.id }),
    ]);
    if (!(courseStaff || manager || superAdmin)) return res.status(403).json({ error: 'Instructor permission required' });
    const { data, error } = await auth.supabase.from('virtual_class_sessions').insert({
      course_id: courseId, title, description: typeof req.body.description === 'string' ? req.body.description.slice(0, 2000) : '',
      host_user_id: auth.user.id, status: 'scheduled', starts_at: req.body.startsAt || null,
    }).select('id, title, status').single();
    if (error) throw error;
    res.status(201).json({ session: data });
  } catch (error) { fail(res, error, 'create_session'); }
});

app.patch('/api/virtual-academy/sessions/:sessionId/status', async (req, res) => {
  try {
    if (!httpRateLimit(req.ip)) return res.status(429).json({ error: 'Rate limit exceeded' });
    const { auth, session, isInstructor } = await getAuthorization(req, req.params.sessionId);
    if (!isInstructor) return res.status(403).json({ error: 'Instructor permission required' });
    const status = req.body?.status;
    if (!['live', 'ended'].includes(status)) return res.status(400).json({ error: 'status must be live or ended' });
    const patch = status === 'live'
      ? { status, starts_at: session.starts_at || new Date().toISOString(), updated_at: new Date().toISOString() }
      : { status, ended_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    const { error } = await auth.supabase.from('virtual_class_sessions').update(patch).eq('id', session.id);
    if (error) throw error;
    io.to(session.id).emit('session:status', { status });
    res.json({ ok: true, status });
  } catch (error) { fail(res, error, 'update_session'); }
});

app.get('/api/virtual-academy/sessions/:sessionId', async (req, res) => {
  try {
    if (!httpRateLimit(req.ip)) return res.status(429).json({ error: 'Rate limit exceeded' });
    const { auth, session, role } = await getAuthorization(req, req.params.sessionId);
    const { data: participant } = await auth.supabase.from('virtual_class_participants')
      .select('hand_raised, mic_allowed, joined_at').eq('session_id', session.id).eq('user_id', auth.user.id).maybeSingle();
    const { data: roster, error } = await auth.supabase.from('virtual_class_participants')
      .select('user_id, role, hand_raised, mic_allowed, joined_at, left_at')
      .eq('session_id', session.id).is('left_at', null).order('joined_at', { ascending: true });
    if (error) throw error;
    const ids = (roster || []).map((item) => item.user_id);
    const { data: people } = ids.length
      ? await auth.supabase.from('profiles').select('id, display_name, avatar_url').in('id', ids)
      : { data: [] };
    const peopleMap = new Map((people || []).map((item) => [item.id, item]));
    const safeRoster = (roster || []).map((item) => ({ ...item, display_name: peopleMap.get(item.user_id)?.display_name || 'Student' }));
    res.json({ session: { id: session.id, courseId: session.course_id, title: session.title, status: session.status }, role, participant, roster: safeRoster });
  } catch (error) { fail(res, error, 'get_session'); }
});

app.post('/api/virtual-academy/sessions/:sessionId/livekit-token', async (req, res) => {
  try {
    if (!httpRateLimit(req.ip)) return res.status(429).json({ error: 'Rate limit exceeded' });
    const { auth, session, isInstructor } = await getAuthorization(req, req.params.sessionId);
    const { data: participant } = await auth.supabase.from('virtual_class_participants')
      .select('mic_allowed').eq('session_id', session.id).eq('user_id', auth.user.id).maybeSingle();
    const canPublish = isInstructor || participant?.mic_allowed === true;
    const identity = auth.user.id;
    const token = new AccessToken(process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET, {
      identity,
      ttl: '10m',
      metadata: JSON.stringify({ sessionId: session.id, role: isInstructor ? 'instructor' : 'student' }),
    });
    token.addGrant({
      roomJoin: true,
      room: session.livekit_room_name,
      canSubscribe: true,
      canPublish,
      canPublishData: false,
      canUpdateOwnMetadata: false,
    });
    res.json({ token: await token.toJwt(), url: process.env.LIVEKIT_URL, identity, canPublish });
  } catch (error) { fail(res, error, 'issue_livekit_token'); }
});

app.post('/api/virtual-academy/sessions/:sessionId/raise-hand', async (req, res) => {
  try {
    if (!httpRateLimit(req.ip)) return res.status(429).json({ error: 'Rate limit exceeded' });
    const { auth, session } = await getAuthorization(req, req.params.sessionId);
    const { error } = await auth.supabase.rpc('virtual_class_raise_hand', { _session_id: session.id });
    if (error) throw error;
    io.to(session.id).emit('participant:hand-raised', { userId: auth.user.id });
    res.json({ ok: true });
  } catch (error) { fail(res, error, 'raise_hand'); }
});

app.post('/api/virtual-academy/sessions/:sessionId/participants/:userId/microphone', async (req, res) => {
  try {
    if (!httpRateLimit(req.ip)) return res.status(429).json({ error: 'Rate limit exceeded' });
    const { auth, session, isInstructor } = await getAuthorization(req, req.params.sessionId);
    if (!isInstructor) return res.status(403).json({ error: 'Instructor permission required' });
    if (typeof req.body?.allowed !== 'boolean') return res.status(400).json({ error: 'allowed must be boolean' });
    const { error } = await auth.supabase.rpc('virtual_class_set_mic_permission', {
      _session_id: session.id, _user_id: req.params.userId, _allowed: req.body.allowed,
    });
    if (error) throw error;
    try {
      await roomService.updateParticipant(session.livekit_room_name, req.params.userId, {
        permission: { canPublish: req.body.allowed, canSubscribe: true, canPublishData: false },
      });
    } catch (roomError) {
      // Participant may not have joined LiveKit yet; the next token uses the persisted permission.
      if (!/not found|does not exist/i.test(roomError.message || '')) throw roomError;
    }
    io.to(session.id).emit('participant:microphone-permission', { userId: req.params.userId, allowed: req.body.allowed });
    res.json({ ok: true, allowed: req.body.allowed });
  } catch (error) { fail(res, error, 'microphone_permission'); }
});

io.use(async (socket, next) => {
  try {
    const accessToken = socket.handshake.auth?.accessToken;
    const sessionId = socket.handshake.auth?.sessionId;
    const auth = await authenticateAccessToken(accessToken);
    const scope = await authorizeVirtualSession(auth, sessionId);
    socket.data.auth = auth;
    socket.data.session = scope.session;
    socket.data.role = scope.role;
    socket.data.userId = auth.user.id;
    next();
  } catch (error) { next(new Error(error.message || 'Unauthorized')); }
});

io.on('connection', async (socket) => {
  const { id: sessionId } = socket.data.session;
  const userId = socket.data.userId;
  const roomKey = sessionId;
  const connectionKey = `${sessionId}:${userId}`;
  const previousSocketId = activeConnections.get(connectionKey);
  activeConnections.set(connectionKey, socket.id);
  if (previousSocketId && previousSocketId !== socket.id) io.sockets.sockets.get(previousSocketId)?.disconnect(true);
  socket.join(roomKey);
  const { supabase } = socket.data.auth;
  const authHeartbeat = setInterval(async () => {
    try {
      const { error } = await supabase.auth.getUser(socket.data.auth.accessToken);
      if (error) throw error;
      await authorizeVirtualSession(socket.data.auth, sessionId);
    } catch {
      socket.disconnect(true);
    }
  }, 5 * 60 * 1000);
  authHeartbeat.unref?.();
  const profile = await supabase.from('profiles').select('display_name, avatar_url').eq('id', userId).maybeSingle();
  const joinResult = await supabase.rpc('virtual_class_join', { _session_id: sessionId });
  if (joinResult.error) {
    socket.emit('session:error', { message: 'Unable to join the participant roster.' });
    socket.disconnect(true);
    return;
  }
  const { data: participantRows } = await supabase.from('virtual_class_participants')
    .select('user_id, role, hand_raised, mic_allowed').eq('session_id', sessionId).is('left_at', null);
  const ids = (participantRows || []).map((item) => item.user_id);
  const { data: participantProfiles } = ids.length
    ? await supabase.from('profiles').select('id, display_name, avatar_url').in('id', ids)
    : { data: [] };
  const profileMap = new Map((participantProfiles || []).map((item) => [item.id, item]));
  socket.emit('players:snapshot', (participantRows || []).map((item) => ({
    id: item.user_id, displayName: profileMap.get(item.user_id)?.display_name || 'Student', role: item.role,
    handRaised: item.hand_raised, micAllowed: item.mic_allowed,
  })));
  socket.emit('session:ready', { sessionId, user: { id: userId, displayName: profile.data?.display_name || 'Student' }, role: socket.data.role });
  socket.to(roomKey).emit('player:joined', { userId, displayName: profile.data?.display_name || 'Student', role: socket.data.role, position: { x: 0, y: 0, z: 0 } });

  socket.on('player:move', (payload) => {
    if (!movementRateLimit(`${socket.id}:move`)) return;
    const previous = recentPositions.get(`${sessionId}:${userId}`) || null;
    const validation = validateMovement(payload, previous);
    if (!validation.ok) return;
    const position = { x: validation.value.position.x, z: validation.value.position.z, at: Date.now() };
    recentPositions.set(`${sessionId}:${userId}`, position);
    socket.to(roomKey).volatile.emit('player:state', {
      userId, displayName: profile.data?.display_name || 'Student', role: socket.data.role, ...validation.value,
    });
  });

  socket.on('chat:message', (payload) => {
    if (!chatRateLimit(`${socket.id}:chat`)) return;
    const validation = validateChatMessage(payload?.message);
    if (!validation.ok) return;
    io.to(roomKey).emit('chat:message', {
      id: `${socket.id}:${Date.now()}`, userId,
      displayName: profile.data?.display_name || 'Student', message: validation.value, sentAt: new Date().toISOString(),
    });
  });

  socket.on('participant:leave', () => socket.disconnect(true));

  socket.on('disconnect', async () => {
    clearInterval(authHeartbeat);
    if (activeConnections.get(connectionKey) !== socket.id) return;
    activeConnections.delete(connectionKey);
    await supabase.rpc('virtual_class_leave', { _session_id: sessionId });
    recentPositions.delete(`${sessionId}:${userId}`);
    movementRateLimit.delete?.(`${socket.id}:move`);
    chatRateLimit.delete?.(`${socket.id}:chat`);
    socket.to(roomKey).emit('player:left', { userId });
  });
});

const port = Number(process.env.PORT || 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a valid TCP port');
server.listen(port, () => console.log(JSON.stringify({ level: 'info', event: 'server_started', port })));

function shutdown(signal) {
  console.log(JSON.stringify({ level: 'info', event: 'shutdown', signal }));
  io.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
