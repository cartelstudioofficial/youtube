import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { ErrorState, PageLoading } from '../components/Skeleton';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { useToast } from '../context/ToastContext';

interface AdminCategory {
  id: number;
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
  games: number;
}

interface FormState {
  name: string;
  description: string;
  sortOrder: number;
}

const EMPTY_FORM: FormState = { name: '', description: '', sortOrder: 100 };

export function AdminCategories() {
  const { toast } = useToast();
  const [categories, setCategories] = useState<AdminCategory[] | null>(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<AdminCategory | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const result = await api.get<{ categories: AdminCategory[] }>('/admin/categories', signal);
      setCategories(result.categories);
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

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setFormError('');
    setEditing(null);
    setCreating(true);
  };

  const openEdit = (category: AdminCategory) => {
    setForm({
      name: category.name,
      description: category.description,
      sortOrder: category.sortOrder,
    });
    setFormError('');
    setEditing(category);
  };

  const closeForm = () => {
    setCreating(false);
    setEditing(null);
    setFormError('');
  };

  const save = async () => {
    if (form.name.trim().length < 2) {
      setFormError('Category names need at least 2 characters.');
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      if (editing) {
        await api.patch(`/admin/categories/${editing.id}`, {
          name: form.name.trim(),
          description: form.description.trim(),
          sortOrder: form.sortOrder,
        });
        toast('Category updated. The catalogue refreshed live.', 'success');
      } else {
        await api.post('/admin/categories', {
          name: form.name.trim(),
          description: form.description.trim(),
          sortOrder: form.sortOrder,
        });
        toast('Category created.', 'success');
      }
      closeForm();
      await load();
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (category: AdminCategory) => {
    if (!window.confirm(`Delete the "${category.name}" category? This cannot be undone.`)) return;
    try {
      await api.delete(`/admin/categories/${category.id}`);
      toast('Category deleted.', 'success');
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  if (error) return <ErrorState title="Categories did not load" message={error} onRetry={() => void load()} />;
  if (!categories) return <PageLoading label="Loading categories" />;

  return (
    <div>
      <div className="panel-head" style={{ marginBottom: 16 }}>
        <div>
          <h2 style={{ fontSize: 22, letterSpacing: '-0.02em' }}>Categories</h2>
          <p className="small muted">Categories structure the storefront rails and the browse filters.</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
          <Icon name="plus" size={14} />
          New category
        </button>
      </div>

      {categories.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Slug</th>
                <th>Games</th>
                <th>Order</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {categories.map((category) => (
                <tr key={category.id}>
                  <td>
                    <strong>{category.name}</strong>
                    {category.description ? <div className="small muted">{category.description}</div> : null}
                  </td>
                  <td className="small muted">{category.slug}</td>
                  <td>{category.games}</td>
                  <td>{category.sortOrder}</td>
                  <td>
                    <div className="row-actions">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(category)}>
                        <Icon name="edit" size={13} />
                        Edit
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void remove(category)}>
                        <Icon name="trash" size={13} />
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty">
          <Icon name="grid" size={26} />
          <strong>No categories yet</strong>
          <p>Create a category before adding games.</p>
        </div>
      )}

      <Modal
        open={creating || Boolean(editing)}
        title={editing ? `Edit ${editing.name}` : 'New category'}
        description="The slug is generated from the name and used in catalogue URLs and filters."
        onClose={closeForm}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={closeForm}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={busy}>
              {busy ? 'Saving…' : editing ? 'Save changes' : 'Create category'}
            </button>
          </>
        }
      >
        <div className="form">
          {formError ? <div className="form-error">{formError}</div> : null}
          <div className="field">
            <label htmlFor="category-name">Name</label>
            <input
              id="category-name"
              className="input"
              value={form.name}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              maxLength={40}
              autoFocus
            />
          </div>
          <div className="field">
            <label htmlFor="category-description">Description</label>
            <input
              id="category-description"
              className="input"
              value={form.description}
              onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
              maxLength={300}
            />
          </div>
          <div className="field">
            <label htmlFor="category-order">Sort order</label>
            <input
              id="category-order"
              className="input"
              type="number"
              min={0}
              max={9999}
              value={form.sortOrder}
              onChange={(event) => setForm((current) => ({ ...current, sortOrder: Number(event.target.value) || 0 }))}
            />
            <span className="field-hint">Lower numbers appear first.</span>
          </div>
        </div>
      </Modal>
    </div>
  );
}
