import { SessionPanel } from "@/components/session/SessionPanel";
import { Button } from "@/components/ui/Button";

/** The same button logs in and creates the account: the API only has the login with Google. */
export function LoginPanel({
  failureText = null,
  isOpeningGoogle = false,
  onLogin,
}: Readonly<{
  failureText?: string | null;
  isOpeningGoogle?: boolean;
  onLogin?: () => void;
}>) {
  return (
    <SessionPanel title="Entrar ou criar conta">
      <p>Entre com a sua conta do Google para jogar.</p>
      {failureText ? (
        <p className="text-sm text-destructive" role="alert">
          {failureText}
        </p>
      ) : null}
      <Button
        className="rounded-full px-6 py-3 text-sm font-black"
        disabled={isOpeningGoogle}
        onClick={onLogin}
        variant="primary"
      >
        {isOpeningGoogle ? "Abrindo o Google..." : "Continuar com o Google"}
      </Button>
      <p className="text-sm">
        Primeira vez aqui? A sua conta é criada quando você entra, sem precisar de uma senha nova.
      </p>
    </SessionPanel>
  );
}
