import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { ErrorState, PageLoading } from '../components/Skeleton';
import { Icon } from '../components/Icons';
import { useToast } from '../context/ToastContext';

interface PlatformSettings {
  submissions_enabled: boolean;
  allow_resubmission: boolean;
  max_upload_mb: number;
  room_ttl_minutes: number;
}

export function AdminSettings() {
  const { toast } = useToast();
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const result = await api.get<{ settings: PlatformSettings }>('/admin/settings', signal);
      setSettings(result.settings);
      setError('');
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const save = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      const result = await api.patch<{ settings: PlatformSettings }>('/admin/settings', {
        submissions_enabled: settings.submissions_enabled,
        allow_resubmission: settings.allow_resubmission,
        max_upload_mb: settings.max_upload_mb,
        room_ttl_minutes: settings.room_ttl_minutes,
      });
      setSettings(result.settings);
      toast('Platform settings saved.', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (error) return <ErrorState title="Settings did not load" message={error} onRetry={() => void load()} />;
  if (!settings) return <PageLoading label="Loading settings" />;

  return (
    <div style={{ maxWidth: 640 }}>
      <div className="panel-head" style={{ marginBottom: 16 }}>
        <div>
          <h2 style={{ fontSize: 22, letterSpacing: '-0.02em' }}>Platform settings</h2>
          <p className="small muted">These switches apply to every developer and room immediately.</p>
        </div>
      </div>

      <div className="panel">
        <div className="form">
          <label className="check" style={{ justifyContent: 'space-between', width: '100%' }}>
            <span>
              <strong>Accept new submissions</strong>
              <span className="small muted" style={{ display: 'block' }}>
                When off, developers cannot upload new builds. Existing submissions are untouched.
              </span>
            </span>
            <input
              type="checkbox"
              checked={settings.submissions_enabled}
              onChange={(event) => setSettings({ ...settings, submissions_enabled: event.target.checked })}
            />
          </label>

          <label className="check" style={{ justifyContent: 'space-between', width: '100%' }}>
            <span>
              <strong>Allow resubmission</strong>
              <span className="small muted" style={{ display: 'block' }}>
                Lets developers upload a replacement for a rejected submission.
              </span>
            </span>
            <input
              type="checkbox"
              checked={settings.allow_resubmission}
              onChange={(event) => setSettings({ ...settings, allow_resubmission: event.target.checked })}
            />
          </label>

          <div className="field">
            <label htmlFor="setting-max-upload">Maximum upload size (MB)</label>
            <input
              id="setting-max-upload"
              className="input"
              type="number"
              min={5}
              max={80}
              value={settings.max_upload_mb}
              onChange={(event) => setSettings({ ...settings, max_upload_mb: Number(event.target.value) || 5 })}
            />
            <span className="field-hint">Between 5 and 80 MB. Applies to new package uploads.</span>
          </div>

          <div className="field">
            <label htmlFor="setting-room-ttl">Big-screen room lifetime (minutes)</label>
            <input
              id="setting-room-ttl"
              className="input"
              type="number"
              min={10}
              max={480}
              value={settings.room_ttl_minutes}
              onChange={(event) => setSettings({ ...settings, room_ttl_minutes: Number(event.target.value) || 10 })}
            />
            <span className="field-hint">Rooms expire after this long, invalidating their join codes.</span>
          </div>

          <div className="inline-actions">
            <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={saving}>
              {saving ? <span className="spinner spinner-sm" /> : <Icon name="check" size={15} />}
              {saving ? 'Saving…' : 'Save settings'}
            </button>
          </div>
        </div>
      </div>

      <div className="callout" style={{ marginTop: 14 }}>
        <Icon name="shield" size={16} />
        <span>
          Admin roles and credentials are stored server-side. Nothing on this page can escalate a player account to an
          administrator.
        </span>
      </div>
    </div>
  );
}
