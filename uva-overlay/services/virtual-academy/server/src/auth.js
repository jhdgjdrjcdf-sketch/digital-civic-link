import { createClient } from '@supabase/supabase-js';

function createUserClient(accessToken) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  return createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export function readBearerToken(req) {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match?.[1] || null;
}

export async function authenticateAccessToken(accessToken) {
  if (!accessToken || typeof accessToken !== 'string' || accessToken.length > 8192) {
    const error = new Error('Unauthorized');
    error.status = 401;
    throw error;
  }
  const supabase = createUserClient(accessToken);
  const { data, error } = await supabase.auth.getUser(accessToken);
  if (error || !data?.user?.id) {
    const unauthorized = new Error('Invalid or expired Supabase session');
    unauthorized.status = 401;
    throw unauthorized;
  }
  return { supabase, user: data.user, accessToken };
}

export async function authorizeVirtualSession(auth, sessionId) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId || '')) {
    const error = new Error('Invalid session id');
    error.status = 400;
    throw error;
  }

  const { data: session, error: sessionError } = await auth.supabase
    .from('virtual_class_sessions')
    .select('id, course_id, title, status, host_user_id, livekit_room_name, starts_at, ended_at')
    .eq('id', sessionId)
    .maybeSingle();

  if (sessionError || !session) {
    const error = new Error('Session not found or access denied');
    error.status = 403;
    throw error;
  }
  if (session.status === 'ended') {
    const error = new Error('This virtual class has ended');
    error.status = 409;
    throw error;
  }

  const [enrollmentResult, staffResult, managerResult, adminResult] = await Promise.all([
    auth.supabase.from('course_enrollments').select('status').eq('course_id', session.course_id).eq('user_id', auth.user.id).maybeSingle(),
    auth.supabase.rpc('is_course_staff', { _course_id: session.course_id, _user_id: auth.user.id }),
    auth.supabase.rpc('has_role', { _role: 'academy_manager', _user_id: auth.user.id }),
    auth.supabase.rpc('has_role', { _role: 'super_admin', _user_id: auth.user.id }),
  ]);
  if (enrollmentResult.error || staffResult.error || managerResult.error || adminResult.error) {
    const error = new Error('Unable to verify course permissions');
    error.status = 503;
    throw error;
  }

  const enrolled = enrollmentResult.data;
  const courseStaff = staffResult.data;
  const manager = managerResult.data;
  const superAdmin = adminResult.data;
  const isInstructor = Boolean(courseStaff || manager || superAdmin || session.host_user_id === auth.user.id);
  const enrolledStatus = enrolled?.status;
  const isEnrolled = ['enrolled', 'in_progress', 'completed'].includes(enrolledStatus);
  if (!isInstructor && !isEnrolled) {
    const error = new Error('You are not enrolled in this course');
    error.status = 403;
    throw error;
  }

  return { session, isInstructor, role: isInstructor ? 'instructor' : 'student' };
}

export async function requireSession(req, res, next) {
  try {
    const accessToken = readBearerToken(req);
    req.virtualAuth = await authenticateAccessToken(accessToken);
    next();
  } catch (error) {
    res.status(error.status || 401).json({ error: error.message || 'Unauthorized' });
  }
}
