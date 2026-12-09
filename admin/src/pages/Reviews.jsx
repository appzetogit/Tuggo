import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api/client.js';
import { Guard } from '../auth/access.jsx';
import { Badge, Button, ErrorText, inputClass } from '../components/ui.jsx';
import { dateTime } from '../format.js';

function Stars({ rating }) {
  return (
    <span className="inline-flex items-center gap-0.5 text-amber-500" aria-label={`${rating} out of 5 stars`}>
      {'★'.repeat(rating)}
      <span className="text-slate-300">{'★'.repeat(5 - rating)}</span>
      <span className="ml-1 text-xs font-medium text-slate-600">{rating}/5</span>
    </span>
  );
}

function Card({ label, value }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-5 py-3">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="text-2xl font-semibold">{value}</p>
    </div>
  );
}

function ReviewModeration({ review, onSave, busy }) {
  const [note, setNote] = useState(review.moderationNote ?? '');
  const nextStatus = review.status === 'published' ? 'hidden' : 'published';
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
      <input
        aria-label="Moderation note"
        placeholder="Moderation note (optional)"
        maxLength={500}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        className={`min-w-0 flex-1 ${inputClass}`}
      />
      <Button
        variant={nextStatus === 'hidden' ? 'outline' : 'success'}
        disabled={busy}
        onClick={() => onSave({ id: review.id, status: nextStatus, moderationNote: note })}
      >
        {nextStatus === 'hidden' ? 'Hide review' : 'Publish review'}
      </Button>
    </div>
  );
}

function FeedbackActions({ item, onSave, busy }) {
  const [status, setStatus] = useState(item.status);
  const [adminNote, setAdminNote] = useState(item.adminNote ?? '');
  return (
    <form
      className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ id: item.id, status, adminNote });
      }}
    >
      <select aria-label="Feedback status" value={status} onChange={(e) => setStatus(e.target.value)} className={inputClass}>
        <option value="new">New</option>
        <option value="reviewed">Reviewed</option>
        <option value="resolved">Resolved</option>
      </select>
      <input
        aria-label="Admin note"
        placeholder="Admin response / internal note"
        maxLength={1000}
        value={adminNote}
        onChange={(e) => setAdminNote(e.target.value)}
        className={`min-w-0 flex-1 ${inputClass}`}
      />
      <Button type="submit" variant="outline" disabled={busy}>Update</Button>
    </form>
  );
}

export default function Reviews() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState('reviews');
  const [page, setPage] = useState(1);

  const [reviewFilters, setReviewFilters] = useState({ authorRole: '', status: '', rating: '' });
  const [feedbackFilters, setFeedbackFilters] = useState({ status: '', category: '', role: '' });

  const reviewParams = new URLSearchParams(
    Object.entries({ page, limit: 10, ...reviewFilters }).filter(([, v]) => v !== ''),
  ).toString();
  const feedbackParams = new URLSearchParams(
    Object.entries({ page, limit: 10, ...feedbackFilters }).filter(([, v]) => v !== ''),
  ).toString();

  const reviewsQuery = useQuery({
    queryKey: ['admin', 'reviews', reviewParams],
    queryFn: () => api(`/admin/reviews?${reviewParams}`),
    placeholderData: keepPreviousData,
  });
  const feedbackQuery = useQuery({
    queryKey: ['admin', 'feedback', feedbackParams],
    queryFn: () => api(`/admin/feedback?${feedbackParams}`),
    placeholderData: keepPreviousData,
  });

  const moderateReview = useMutation({
    mutationFn: ({ id, status, moderationNote }) =>
      api(`/admin/reviews/${id}`, { method: 'PATCH', body: { status, moderationNote } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'reviews'] }),
  });

  const updateFeedback = useMutation({
    mutationFn: ({ id, status, adminNote }) =>
      api(`/admin/feedback/${id}`, { method: 'PATCH', body: { status, adminNote } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'feedback'] }),
  });

  const activeData = tab === 'reviews' ? reviewsQuery.data : feedbackQuery.data;
  const lastPage = activeData ? Math.max(1, Math.ceil(activeData.total / activeData.limit)) : 1;
  const reviewStats = reviewsQuery.data?.stats;
  const feedbackStats = feedbackQuery.data?.stats;

  return (
    <>
      <h1 className="text-2xl font-bold">Reviews & Feedback</h1>
      <p className="mt-1 text-sm text-slate-500">Moderate trip reviews and manage user and owner feedback.</p>

      <div className="mt-4 flex flex-wrap gap-3">
        <Card label="Average car rating" value={reviewStats?.averageRating ? `${reviewStats.averageRating} ★` : '—'} />
        <Card label="Published reviews" value={reviewStats?.publishedCount ?? '…'} />
        <Card label="Hidden reviews" value={reviewStats?.hiddenCount ?? '…'} />
        <Card label="New feedback" value={feedbackStats?.newCount ?? '…'} />
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button variant={tab === 'reviews' ? 'primary' : 'outline'} onClick={() => { setTab('reviews'); setPage(1); }}>
          Trip reviews
        </Button>
        <Button variant={tab === 'feedback' ? 'primary' : 'outline'} onClick={() => { setTab('feedback'); setPage(1); }}>
          Platform feedback
        </Button>

        {tab === 'reviews' ? (
          <div className="ml-auto flex flex-wrap gap-2">
            <select
              aria-label="Filter by author role"
              className={inputClass}
              value={reviewFilters.authorRole}
              onChange={(e) => { setReviewFilters((f) => ({ ...f, authorRole: e.target.value })); setPage(1); }}
            >
              <option value="">All roles</option>
              <option value="user">Renter reviews</option>
              <option value="owner">Owner reviews</option>
            </select>
            <select
              aria-label="Filter by status"
              className={inputClass}
              value={reviewFilters.status}
              onChange={(e) => { setReviewFilters((f) => ({ ...f, status: e.target.value })); setPage(1); }}
            >
              <option value="">All status</option>
              <option value="published">Published</option>
              <option value="hidden">Hidden</option>
            </select>
            <select
              aria-label="Filter by rating"
              className={inputClass}
              value={reviewFilters.rating}
              onChange={(e) => { setReviewFilters((f) => ({ ...f, rating: e.target.value })); setPage(1); }}
            >
              <option value="">All ratings</option>
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>{n} ★</option>
              ))}
            </select>
          </div>
        ) : (
          <div className="ml-auto flex flex-wrap gap-2">
            <select
              aria-label="Filter by feedback status"
              className={inputClass}
              value={feedbackFilters.status}
              onChange={(e) => { setFeedbackFilters((f) => ({ ...f, status: e.target.value })); setPage(1); }}
            >
              <option value="">All status</option>
              <option value="new">New</option>
              <option value="reviewed">Reviewed</option>
              <option value="resolved">Resolved</option>
            </select>
            <select
              aria-label="Filter by category"
              className={inputClass}
              value={feedbackFilters.category}
              onChange={(e) => { setFeedbackFilters((f) => ({ ...f, category: e.target.value })); setPage(1); }}
            >
              <option value="">All categories</option>
              <option value="bug">Bug</option>
              <option value="feature">Feature</option>
              <option value="service">Service</option>
              <option value="other">Other</option>
            </select>
            <select
              aria-label="Filter by user role"
              className={inputClass}
              value={feedbackFilters.role}
              onChange={(e) => { setFeedbackFilters((f) => ({ ...f, role: e.target.value })); setPage(1); }}
            >
              <option value="">All roles</option>
              <option value="user">Users</option>
              <option value="owner">Owners</option>
            </select>
          </div>
        )}
      </div>

      <div className="mt-2">
        <ErrorText error={reviewsQuery.error || feedbackQuery.error || moderateReview.error || updateFeedback.error} />
      </div>

      {tab === 'reviews' && (
        <div className="mt-4 space-y-3">
          {reviewsQuery.isPending && <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500">Loading…</p>}
          {reviewsQuery.data?.items.length === 0 && (
            <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500">No reviews found.</p>
          )}
          {reviewsQuery.data?.items.map((r) => (
            <article key={r.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Stars rating={r.rating} />
                  <Badge status={r.status} />
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium capitalize text-slate-600">
                    {r.authorRole === 'user' ? 'Renter -> Car' : 'Owner -> Renter'}
                  </span>
                </div>
                <span className="text-xs text-slate-500">{dateTime(r.createdAt)}</span>
              </div>
              <p className="mt-2 text-sm text-slate-600">
                <span className="font-medium text-slate-800">{r.author?.name}</span> ({r.author?.phone})
                {' → '}
                <span className="font-medium text-slate-800">{r.targetUser?.name}</span> ({r.targetUser?.phone})
                {r.car && <> · <span className="font-medium text-slate-800">{r.car.name}</span> ({r.car.regNo})</>}
              </p>
              {r.comment && <p className="mt-2 text-sm">{r.comment}</p>}
              {r.tags?.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {r.tags.map((t) => (
                    <span key={t} className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs text-indigo-700 capitalize">
                      {t.replaceAll('_', ' ')}
                    </span>
                  ))}
                </div>
              )}
              {r.reply && (
                <div className="mt-2 rounded-lg bg-slate-50 p-2.5 text-sm">
                  <span className="font-medium text-slate-700">Owner reply: </span>
                  {r.reply.text}
                </div>
              )}
              <Guard module="reviews">
                <ReviewModeration
                  key={`${r.id}-${r.status}-${r.moderationNote}`}
                  review={r}
                  busy={moderateReview.isPending}
                  onSave={(payload) => moderateReview.mutate(payload)}
                />
              </Guard>
            </article>
          ))}
        </div>
      )}

      {tab === 'feedback' && (
        <div className="mt-4 space-y-3">
          {feedbackQuery.isPending && <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500">Loading…</p>}
          {feedbackQuery.data?.items.length === 0 && (
            <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500">No feedback found.</p>
          )}
          {feedbackQuery.data?.items.map((f) => (
            <article key={f.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge status={f.status} />
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium capitalize text-slate-600">{f.category}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium capitalize text-slate-600">{f.role}</span>
                  {f.rating && <Stars rating={f.rating} />}
                </div>
                <span className="text-xs text-slate-500">{dateTime(f.createdAt)}</span>
              </div>
              <p className="mt-2 text-sm text-slate-600">
                <span className="font-medium text-slate-800">{f.user?.name}</span> ({f.user?.phone})
                {f.bookingId && <> · Booking ID {f.bookingId}</>}
              </p>
              {f.subject && <p className="mt-2 font-medium">{f.subject}</p>}
              <p className="mt-1 text-sm">{f.message}</p>
              <Guard module="reviews">
                <FeedbackActions
                  key={`${f.id}-${f.status}-${f.adminNote}`}
                  item={f}
                  busy={updateFeedback.isPending}
                  onSave={(payload) => updateFeedback.mutate(payload)}
                />
              </Guard>
            </article>
          ))}
        </div>
      )}

      <div className="mt-4 flex items-center justify-between text-sm text-slate-500">
        <span>{activeData?.total ?? 0} total · page {page} / {lastPage}</span>
        <span className="space-x-2">
          <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
          <Button variant="outline" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>Next</Button>
        </span>
      </div>
    </>
  );
}
