import { useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button, Input } from '../components/ui/index.ts';

export interface LoginFormValues {
  identifier: string;
  password: string;
  rememberMe: boolean;
}

export interface LoginFormProps {
  identifierLabel?: string;
  identifierPlaceholder?: string;
  passwordLabel?: string;
  passwordPlaceholder?: string;
  submitLabel?: string;
  forgotPasswordHref?: string;
  rememberStorageKey?: string;
  loading?: boolean;
  onSubmit: (values: LoginFormValues) => void | Promise<void>;
}

function readStoredIdentifier(key?: string): {
  identifier: string;
  remembered: boolean;
} {
  if (!key || typeof window === 'undefined') {
    return { identifier: '', remembered: false };
  }
  try {
    const saved = window.localStorage.getItem(key) ?? '';
    const pref = window.localStorage.getItem(`${key}:pref`);
    return {
      identifier: saved,
      remembered: pref !== '0',
    };
  } catch {
    // Ignore storage read failures in private browsing modes.
  }
  return { identifier: '', remembered: true };
}

export function LoginForm({
  identifierLabel = 'Email',
  identifierPlaceholder = 'nama@kantor.id',
  passwordLabel = 'Password',
  passwordPlaceholder = 'Password',
  submitLabel = 'Masuk',
  forgotPasswordHref = '/lupa-password',
  rememberStorageKey,
  loading = false,
  onSubmit,
}: LoginFormProps) {
  const initialRemember = readStoredIdentifier(rememberStorageKey);
  const [identifier, setIdentifier] = useState(initialRemember.identifier);
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(initialRemember.remembered);
  const [submitted, setSubmitted] = useState(false);

  const rememberCheckboxId = useId();

  const identifierError =
    submitted && !identifier.trim() ? `${identifierLabel} wajib diisi.` : undefined;
  const passwordError =
    submitted && !password ? `${passwordLabel} wajib diisi.` : undefined;

  const isReady = Boolean(identifier.trim() && password);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitted(true);
    const trimmed = identifier.trim();
    if (!trimmed || !password) return;

    if (rememberStorageKey && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(
          `${rememberStorageKey}:pref`,
          rememberMe ? '1' : '0',
        );
        if (rememberMe) {
          window.localStorage.setItem(rememberStorageKey, trimmed);
        } else {
          window.localStorage.removeItem(rememberStorageKey);
        }
      } catch {
        // Ignore storage write errors.
      }
    }

    void onSubmit({ identifier: trimmed, password, rememberMe });
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <Input
        label={identifierLabel}
        type="text"
        autoComplete="username"
        required
        disabled={loading}
        placeholder={identifierPlaceholder}
        value={identifier}
        onChange={(e) => setIdentifier(e.target.value)}
        error={identifierError}
        className="h-11 rounded-[var(--radius-md)]"
      />

      <Input
        label={passwordLabel}
        type="password"
        autoComplete="current-password"
        required
        disabled={loading}
        placeholder={passwordPlaceholder}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={passwordError}
        className="h-11 rounded-[var(--radius-md)]"
      />

      <div className="flex items-center justify-between gap-3 text-sm pt-0.5">
        <label
          htmlFor={rememberCheckboxId}
          className="inline-flex items-center gap-2 text-[var(--color-text-secondary)] cursor-pointer select-none"
        >
          <input
            id={rememberCheckboxId}
            type="checkbox"
            checked={rememberMe}
            disabled={loading}
            onChange={(e) => setRememberMe(e.target.checked)}
            className="size-4 rounded border-[var(--color-border-strong)] accent-[var(--color-accent)] cursor-pointer"
          />
          <span>Ingat saya</span>
        </label>

        <Link
          to={forgotPasswordHref}
          className="font-semibold text-[var(--color-accent-text)] hover:text-[var(--color-accent-hover)] hover:underline"
        >
          Lupa password?
        </Link>
      </div>

      <Button
        type="submit"
        size="lg"
        fullWidth
        loading={loading}
        className={[
          'h-11 rounded-[var(--radius-md)] font-semibold transition-opacity',
          !isReady && !loading ? 'opacity-65 hover:opacity-85' : '',
        ].join(' ')}
      >
        {loading ? 'Memproses...' : submitLabel}
      </Button>
    </form>
  );
}
