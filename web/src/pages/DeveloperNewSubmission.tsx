import { useNavigate } from 'react-router-dom';
import { GameUploadForm } from '../components/GameUploadForm';
import { useToast } from '../context/ToastContext';
import type { Submission } from '../lib/types';

export function DeveloperNewSubmission() {
  const navigate = useNavigate();
  const { toast } = useToast();

  return (
    <div>
      <div className="panel-head" style={{ marginBottom: 16 }}>
        <div>
          <h2 style={{ fontSize: 22, letterSpacing: '-0.02em' }}>Submit a game</h2>
          <p className="small muted">
            Upload a ZIP build and the listing metadata. Nothing is published automatically: a moderator reviews every
            build first.
          </p>
        </div>
      </div>
      <GameUploadForm
        endpoint="/developer/submissions"
        submitLabel="Submit for review"
        onSuccess={(result) => {
          const submission = result.submission as Submission | undefined;
          toast('Build validated and queued for review.', 'success');
          if (submission?.id) navigate(`/developer/submissions/${submission.id}`);
          else navigate('/developer/submissions');
        }}
      />
    </div>
  );
}
