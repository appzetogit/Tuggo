import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useState } from 'react';
import { Guard } from '../auth/access.jsx';
import { api, apiBlob } from '../api/client.js';
import { Badge, Button, ErrorText, inputClass } from './ui.jsx';

const labels = { driving_licence: 'Driving Licence', id_proof: 'ID Proof' };
const date = (value) => new Date(value).toLocaleDateString('en-IN');

function KycCard({ doc, onDone }) {
  const [reason, setReason] = useState('');
  const view = useMutation({
    mutationFn: async () => {
      const url = URL.createObjectURL(await apiBlob(`/admin/kyc/${doc.id}/file`));
      return { url, mime: doc.mime };
    },
  });
  const review = useMutation({
    mutationFn: (body) => api(`/admin/kyc/${doc.id}`, { method: 'PATCH', body }),
    onSettled: onDone,
  });

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="font-medium">{labels[doc.type]}</p>
          <p className="text-xs text-slate-500">
            Uploaded {date(doc.createdAt)}
            {doc.expiry && ` · Expiry ${date(doc.expiry)}`}
          </p>
        </div>
        <Badge status={doc.status} />
      </div>
      {doc.reason && <p className="text-sm text-red-600">Reason: {doc.reason}</p>}

      {!view.data && (
        <Button variant="outline" disabled={view.isPending} onClick={() => view.mutate()}>
          View document
        </Button>
      )}
      {view.data?.mime.startsWith('image/') && (
        <img src={view.data.url} alt={labels[doc.type]} className="max-h-72 rounded-lg border border-slate-200" />
      )}
      {view.data?.mime === 'application/pdf' && (
        <a href={view.data.url} target="_blank" rel="noreferrer" className="text-sm text-indigo-600 underline">
          Open PDF
        </a>
      )}

      {doc.status === 'pending' && (
        <Guard module="users">
        <div className="flex flex-wrap gap-2">
          <Button variant="success" disabled={review.isPending} onClick={() => review.mutate({ status: 'approved' })}>
            Approve
          </Button>
          <input
            aria-label="Rejection reason"
            placeholder="Rejection reason"
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={`min-w-0 flex-1 ${inputClass}`}
          />
          <Button
            variant="danger"
            disabled={review.isPending || !reason.trim()}
            onClick={() => review.mutate({ status: 'rejected', reason })}
          >
            Reject
          </Button>
        </div>
        </Guard>
      )}
      <ErrorText error={view.error || review.error} />
    </div>
  );
}

function OwnerApproval({ user, onDone }) {
  const [reason, setReason] = useState('');
  const decide = useMutation({
    mutationFn: (body) => api(`/admin/users/${user.id}/owner-approval`, { method: 'PATCH', body }),
    onSuccess: onDone,
  });

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Owner approval</h3>
        <Badge status={user.ownerApproval} />
      </div>
      {user.ownerRejectReason && <p className="text-sm text-red-600">Reason: {user.ownerRejectReason}</p>}
      {user.kyc.owner !== 'approved' && user.ownerApproval !== 'approved' && (
        <p className="text-sm text-slate-500">Approve the KYC documents below first.</p>
      )}
      <Guard module="users">
        <div className="flex flex-wrap gap-2">
          {user.ownerApproval !== 'approved' && (
            <Button variant="success" disabled={decide.isPending || user.kyc.owner !== 'approved'} onClick={() => decide.mutate({ status: 'approved' })}>
              Approve owner
            </Button>
          )}
          {user.ownerApproval !== 'rejected' && (
            <>
              <input
                aria-label="Owner rejection reason"
                placeholder="Rejection reason"
                maxLength={300}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className={`min-w-0 flex-1 ${inputClass}`}
              />
              <Button variant="danger" disabled={decide.isPending || !reason.trim()} onClick={() => decide.mutate({ status: 'rejected', reason })}>
                Reject owner
              </Button>
            </>
          )}
        </div>
      </Guard>
      <ErrorText error={decide.error} />
    </div>
  );
}

export default function UserDrawer({ id, onClose }) {
  const queryClient = useQueryClient();
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['users'] });
    queryClient.invalidateQueries({ queryKey: ['stats'] });
  };
  const { data: user, error } = useQuery({
    queryKey: ['users', 'detail', id],
    queryFn: () => api(`/admin/users/${id}`),
  });
  const setStatus = useMutation({
    mutationFn: (status) => api(`/admin/users/${id}/status`, { method: 'PATCH', body: { status } }),
    onSuccess: refresh,
  });
  const [confirming, setConfirming] = useState(false);
  const blocked = user?.status === 'blocked';

  return (
    <div className="fixed inset-0 z-10 flex justify-end bg-slate-900/40" onClick={onClose}>
      <aside
        role="dialog"
        aria-label="User detail"
        className="h-full w-full max-w-lg space-y-4 overflow-y-auto bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-xl font-bold">{user?.name || user?.phone || 'Loading…'}</h2>
            <p className="text-sm text-slate-500">
              {user?.phone} {user?.email && `· ${user.email}`}
            </p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-2 hover:bg-slate-100">
            <X size={20} />
          </button>
        </div>
        <ErrorText error={error} />

        {user && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Badge status={user.status} />
              {user.roles.map((role) => (
                <Badge key={role} status={user.kyc[role]}>{role}: {user.kyc[role]}</Badge>
              ))}
            </div>
            {user.bank && (
              <p className="text-sm">
                Bank: {user.bank.accountName} · {user.bank.ifsc} · ****{user.bank.accountLast4}
              </p>
            )}

            {user.roles.includes('owner') && <OwnerApproval key={user.ownerApproval} user={user} onDone={refresh} />}

            <h3 className="font-semibold">KYC documents</h3>
            {user.documents.length === 0 && <p className="text-sm text-slate-500">No documents uploaded yet.</p>}
            {user.documents.map((doc) => (
              <KycCard key={doc.id} doc={doc} onDone={refresh} />
            ))}

            <Guard module="users">
            <div className="border-t border-slate-200 pt-4">
              {confirming ? (
                <div className="flex items-center gap-2 text-sm">
                  <span>{blocked ? 'Unblock user?' : 'Block user? They will be logged out.'}</span>
                  <Button
                    variant={blocked ? 'success' : 'danger'}
                    disabled={setStatus.isPending}
                    onClick={() => setStatus.mutate(blocked ? 'active' : 'blocked', { onSuccess: () => setConfirming(false) })}
                  >
                    Confirm
                  </Button>
                  <Button variant="outline" onClick={() => setConfirming(false)}>Cancel</Button>
                </div>
              ) : (
                <Button variant="outline" onClick={() => setConfirming(true)}>
                  {blocked ? 'Unblock account' : 'Block account'}
                </Button>
              )}
              <ErrorText error={setStatus.error} />
            </div>
            </Guard>
          </>
        )}
      </aside>
    </div>
  );
}
