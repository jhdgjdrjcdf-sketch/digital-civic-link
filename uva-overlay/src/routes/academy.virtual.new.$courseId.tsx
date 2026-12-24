import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useSession } from '@/lib/auth';

export const Route = createFileRoute('/academy/virtual/new/$courseId')({ component: CreateVirtualSessionPage });

function CreateVirtualSessionPage() {
  const { courseId } = Route.useParams();
  const navigate = useNavigate();
  const { data: session, isPending } = useSession();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function createSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.access_token) { toast.error('سجّل الدخول أولاً.'); return; }
    setSubmitting(true);
    try {
      const api = (import.meta.env.VITE_VIRTUAL_ACADEMY_API_URL || '').replace(/\/$/, '');
      if (!api) throw new Error('لم يتم إعداد عنوان خدمة الأكاديمية الافتراضية.');
      const response = await fetch(`${api}/api/virtual-academy/courses/${courseId}/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ title, description }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'تعذر إنشاء المحاضرة.');
      toast.success('تم إنشاء قاعة المحاضرة.');
      await navigate({ to: '/academy/virtual/$sessionId', params: { sessionId: result.session.id } });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'تعذر إنشاء المحاضرة.');
    } finally { setSubmitting(false); }
  }

  if (isPending) return <main className="uva-page"><div className="uva-loading">جارٍ التحقق من الجلسة…</div></main>;

  return (
    <main className="uva-create-page" dir="rtl">
      <form className="uva-create-card" onSubmit={createSession}>
        <p className="uva-create-eyebrow">DIGITAL CIVIC LINK · VIRTUAL ACADEMY</p>
        <h1>إنشاء قاعة افتراضية</h1>
        <p>سيتم التحقق من دورك في الدورة على الخادم قبل إنشاء القاعة.</p>
        <label htmlFor="uva-session-title">عنوان المحاضرة</label>
        <input id="uva-session-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} required />
        <label htmlFor="uva-session-description">وصف مختصر (اختياري)</label>
        <textarea id="uva-session-description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} rows={4} />
        <div className="uva-create-actions">
          <button type="submit" disabled={submitting || !title.trim()}>{submitting ? 'جارٍ الإنشاء…' : 'إنشاء القاعة والدخول'}</button>
          <button type="button" className="uva-secondary" onClick={() => navigate({ to: '/academy/$courseId', params: { courseId } })}>إلغاء</button>
        </div>
      </form>
    </main>
  );
}
