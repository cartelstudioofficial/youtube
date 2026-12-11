import { useState } from 'react';
import { Link } from 'react-router-dom';
import { GameUploadForm } from '../components/GameUploadForm';
import { useToast } from '../context/ToastContext';
import { Icon } from '../components/Icons';

interface UploadResult {
  ok: boolean;
  gameId: string;
  slug: string;
  published: boolean;
  previewUrl: string;
  message: string;
}

export function AdminNewGame() {
  const { toast } = useToast();
  const [result, setResult] = useState<UploadResult | null>(null);

  if (result) {
    return (
      <div className="panel" style={{ padding: 28 }}>
        <p className="eyebrow">Internal upload</p>
        <h2 style={{ fontSize: 26, letterSpacing: '-0.03em', marginTop: 6 }}>
          {result.published ? 'Game published' : 'Build uploaded privately'}
        </h2>
        <p className="muted" style={{ marginTop: 8 }}>
          {result.message}
        </p>
        <div className="inline-actions" style={{ marginTop: 18 }}>
          <a href={result.previewUrl} target="_blank" rel="noreferrer" className="btn btn-primary">
            <Icon name="eye" size={15} />
            Preview the build
          </a>
          {result.published ? (
            <Link to={`/game/${result.slug}`} className="btn btn-secondary">
              <Icon name="external" size={14} />
              Open public page
            </Link>
          ) : (
            <Link to="/admin/games?status=UNPUBLISHED" className="btn btn-secondary">
              Manage unpublished games
            </Link>
          )}
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setResult(null);
              toast('Ready for another internal upload.');
            }}
          >
            Add another
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="panel-head" style={{ marginBottom: 16 }}>
        <div>
          <h2 style={{ fontSize: 22, letterSpacing: '-0.02em' }}>Add an internal game</h2>
          <p className="small muted">
            Upload an official Cartel Studio build through the same validation pipeline. Choose whether to publish it
            immediately or keep it private and preview it first.
          </p>
        </div>
      </div>
      <GameUploadForm
        endpoint="/admin/games"
        submitLabel="Upload internal game"
        admin
        onSuccess={(data) => {
          setResult(data as unknown as UploadResult);
          toast('Internal game uploaded and validated.', 'success');
        }}
      />
    </div>
  );
}
