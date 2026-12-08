'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { apiRequest } from '../lib/csrf-client';

const POLL_INTERVAL_MS = 30000;

function formatNotificationTime(isoString) {
  if (!isoString) return '';
  try {
    return new Date(isoString).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return String(isoString);
  }
}

export default function NotificationBell({
  refreshKey = 0,
  onNotificationsChanged,
}) {
  const router = useRouter();
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const fetchingCountRef = useRef(false);
  const fetchingListRef = useRef(false);

  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState('');
  const [notice, setNotice] = useState('');
  const [markingAll, setMarkingAll] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const fetchUnreadCount = useCallback(async () => {
    if (fetchingCountRef.current) return;
    fetchingCountRef.current = true;
    try {
      const res = await apiRequest('/api/crm/notifications/unread-count');
      if (res.ok) {
        const nextCount = Number(res.payload?.data?.unreadCount ?? 0);
        setUnreadCount((prev) => {
          if (prev !== nextCount && onNotificationsChanged && nextCount > prev) {
            onNotificationsChanged();
          }
          return nextCount;
        });
      }
    } finally {
      fetchingCountRef.current = false;
    }
  }, [onNotificationsChanged]);

  const fetchNotifications = useCallback(async () => {
    if (fetchingListRef.current) return;
    fetchingListRef.current = true;
    setLoadingList(true);
    setListError('');
    try {
      const res = await apiRequest('/api/crm/notifications?page=1&limit=15');
      if (!res.ok) {
        setListError(res.payload?.message || 'Unable to load notifications.');
        return;
      }
      setNotifications(res.payload?.data?.notifications || []);
      setUnreadCount(Number(res.payload?.data?.unreadCount ?? 0));
    } catch {
      setListError('Network error while loading notifications.');
    } finally {
      setLoadingList(false);
      fetchingListRef.current = false;
    }
  }, []);

  useEffect(() => {
    fetchUnreadCount();
    if (open) {
      fetchNotifications();
    }
  }, [refreshKey, open, fetchUnreadCount, fetchNotifications]);

  useEffect(() => {
    const timerId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchUnreadCount();
        if (open) {
          fetchNotifications();
        }
      }
    }, POLL_INTERVAL_MS);

    function handleVisibilityOrFocus() {
      if (document.visibilityState === 'visible') {
        fetchUnreadCount();
        if (open) {
          fetchNotifications();
        }
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(timerId);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [open, fetchUnreadCount, fetchNotifications]);

  useEffect(() => {
    if (!open) return undefined;

    function handlePointerDown(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
        setNotice('');
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        setNotice('');
        triggerRef.current?.focus();
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  function handleToggle() {
    setNotice('');
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        fetchNotifications();
      }
      return next;
    });
  }

  async function handleMarkAllRead() {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    setNotice('');
    try {
      const res = await apiRequest('/api/crm/notifications/read-all', {
        method: 'PATCH',
      });
      if (!res.ok) {
        setListError(res.payload?.message || 'Unable to mark notifications as read.');
        return;
      }
      setNotifications((prev) =>
        prev.map((item) => ({ ...item, isRead: true, readAt: item.readAt || new Date().toISOString() }))
      );
      setUnreadCount(0);
      if (onNotificationsChanged) {
        onNotificationsChanged();
      }
    } finally {
      setMarkingAll(false);
    }
  }

  async function handleItemClick(item) {
    setNotice('');

    if (!item.isRead && busyId !== item.id) {
      setBusyId(item.id);
      try {
        const res = await apiRequest(`/api/crm/notifications/${item.id}/read`, {
          method: 'PATCH',
        });
        if (res.ok) {
          setNotifications((prev) =>
            prev.map((row) =>
              row.id === item.id
                ? { ...row, isRead: true, readAt: new Date().toISOString() }
                : row
            )
          );
          setUnreadCount(Number(res.payload?.data?.unreadCount ?? Math.max(0, unreadCount - 1)));
          if (onNotificationsChanged) {
            onNotificationsChanged();
          }
        }
      } finally {
        setBusyId(null);
      }
    }

    if (item.canAccessLead && item.leadId) {
      setOpen(false);
      router.push(`/dashboard/leads/${item.leadId}`);
      return;
    }

    setNotice(item.inaccessibleReason || 'This customer record is no longer accessible.');
  }

  const badgeLabel = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <div className="notif-anchor" ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        className="notif-bell-btn"
        aria-expanded={open}
        aria-controls="crm-notifications-panel"
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
        onClick={handleToggle}
      >
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="notif-badge" data-testid="notification-unread-badge">
            {badgeLabel}
          </span>
        )}
      </button>

      {open && (
        <section
          id="crm-notifications-panel"
          className="notif-panel"
          aria-label="Notifications"
        >
          <div className="notif-panel-header">
            <div>
              <strong>Notifications</strong>
              {unreadCount > 0 && (
                <span className="meta-text" style={{ marginLeft: '0.45rem', fontSize: '0.8rem' }}>
                  ({unreadCount} unread)
                </span>
              )}
            </div>
            <div className="notif-panel-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={unreadCount === 0 || markingAll}
                onClick={handleMarkAllRead}
              >
                {markingAll ? 'Updating...' : 'Mark All as Read'}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                aria-label="Close notifications panel"
                onClick={() => {
                  setOpen(false);
                  setNotice('');
                  triggerRef.current?.focus();
                }}
              >
                Close
              </button>
            </div>
          </div>

          {notice && (
            <div role="status" className="notif-inline-notice">
              {notice}
            </div>
          )}

          {loadingList && notifications.length === 0 ? (
            <p role="status" className="meta-text" style={{ padding: '1rem' }}>
              Loading notifications...
            </p>
          ) : listError ? (
            <div role="alert" className="alert alert-error" style={{ margin: '0.75rem' }}>
              {listError}
            </div>
          ) : notifications.length === 0 ? (
            <p className="meta-text" style={{ padding: '1rem', margin: 0 }}>
              No notifications yet. New enquiries and pipeline updates will appear here.
            </p>
          ) : (
            <ul className="notif-list">
              {notifications.map((item) => (
                <li
                  key={item.id}
                  className={`notif-item ${item.isRead ? 'is-read' : 'is-unread'}`}
                >
                  <button
                    type="button"
                    className="notif-item-btn"
                    onClick={() => handleItemClick(item)}
                  >
                    <div className="notif-item-top">
                      <span className="notif-item-title">
                        {!item.isRead && <span className="notif-dot" aria-hidden="true" />}
                        <span>{item.title}</span>
                      </span>
                      <span className="notif-item-status">
                        {item.isRead ? 'Read' : 'Unread'}
                      </span>
                    </div>
                    <p className="notif-item-message">{item.message}</p>
                    <div className="notif-item-meta">
                      <span>{formatNotificationTime(item.createdAt)}</span>
                      {item.canAccessLead && item.leadId ? (
                        <span className="notif-item-link">Open lead &rarr;</span>
                      ) : (
                        <span>Info only</span>
                      )}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
