"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

type Step = "email" | "password";
type Proof = "CURRENT_PASSWORD" | "RECOVERY_CODE" | "ADMIN_TOKEN";

async function postJson(url: string, body: unknown) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => null)) as { error?: { message?: string }; recoveryCodesOnce?: string[]; message?: string; state?: string } | null;
  return { ok: response.ok, payload };
}

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [step, setStep] = useState<Step>("email");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [message, setMessage] = useState("");
  const [denied, setDenied] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [adminToken, setAdminToken] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [proofType, setProofType] = useState<Proof>("CURRENT_PASSWORD");
  const [proof, setProof] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [savedCodes, setSavedCodes] = useState(false);
  const requestSeq = useRef(0);
  const router = useRouter();

  function resetFlow(nextEmail: string) {
    setEmail(nextEmail);
    setStep("email");
    setPassword("");
    setMessage("");
    setDenied(false);
    setSetupOpen(false);
    setResetOpen(false);
    setCodes(null);
    setSavedCodes(false);
    requestSeq.current += 1;
  }

  async function onPasswordStep() {
    const seq = ++requestSeq.current;
    const sentEmail = email;
    setBusy(true);
    setMessage("");
    setDenied(false);
    const result = await postJson("/api/auth/password-step", { email: sentEmail });
    if (seq !== requestSeq.current || sentEmail !== email) return;
    setBusy(false);
    if (!result.ok) {
      setMessage(result.payload?.error?.message ?? "요청을 처리하지 못했습니다.");
      return;
    }
    if (result.payload?.state === "DENIED") {
      setDenied(true);
      return;
    }
    if (result.payload?.state === "FIRST_SETUP") {
      setSetupOpen(true);
      return;
    }
    if (result.payload?.state === "PASSWORD_REQUIRED") setStep("password");
  }

  async function onSetup() {
    setBusy(true);
    const result = await postJson("/api/auth/password/setup", { email, adminToken, newPassword: nextPassword, confirmPassword });
    setBusy(false);
    setAdminToken("");
    setNextPassword("");
    setConfirmPassword("");
    if (!result.ok) {
      setMessage(result.payload?.error?.message ?? "비밀번호를 설정하지 못했습니다.");
      return;
    }
    setCodes(result.payload?.recoveryCodesOnce ?? []);
    setSetupOpen(false);
  }

  async function onLogin() {
    setBusy(true);
    const result = await postJson("/api/auth/login", { email, password });
    setBusy(false);
    setPassword("");
    if (!result.ok) {
      setMessage(result.payload?.error?.message ?? "이메일 또는 비밀번호를 확인하세요.");
      return;
    }
    router.push("/");
    router.refresh();
  }

  async function onReset() {
    setBusy(true);
    const result = await postJson("/api/auth/password/reset", {
      email,
      proofType,
      proof,
      newPassword: nextPassword,
      confirmPassword,
    });
    setBusy(false);
    setProof("");
    setNextPassword("");
    setConfirmPassword("");
    if (!result.ok) {
      setMessage(result.payload?.error?.message ?? "비밀번호를 바꾸지 못했습니다.");
      return;
    }
    setCodes(result.payload?.recoveryCodesOnce ?? []);
    setResetOpen(false);
    setStep("password");
    setMessage("비밀번호가 변경되었습니다. 다시 로그인해 주세요.");
  }

  function downloadCodes() {
    if (!codes) return;
    const blob = new Blob([`${codes.join("\n")}\n`], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "nobrain-invest-recovery-codes.txt";
    link.click();
    URL.revokeObjectURL(url);
  }

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-10">
      <p className="text-sm font-medium text-teal">nobrain invest</p>
      <h1 className="mt-2 text-3xl font-semibold text-navy">로그인</h1>
      <p className="mt-2 text-sm leading-6 text-muted">허용된 이메일만 계좌와 행동 지시를 볼 수 있습니다. 메일은 보내지 않습니다.</p>
      <label className="mt-8 text-sm font-medium" htmlFor="email">이메일</label>
      <input
        id="email"
        type="email"
        autoComplete="username"
        value={email}
        onChange={(event) => resetFlow(event.target.value)}
        className="mt-2 rounded-xl border border-line bg-card px-3 py-3"
      />
      {step === "email" ? (
        <button type="button" disabled={!emailValid || busy} onClick={onPasswordStep} className="mt-3 rounded-xl bg-navy px-4 py-3 font-medium text-white disabled:opacity-40">
          비밀번호
        </button>
      ) : (
        <div className="mt-4">
          <label className="text-sm font-medium" htmlFor="password">비밀번호</label>
          <div className="mt-2 flex gap-2">
            <input id="password" type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-line bg-card px-3 py-3" />
            <button type="button" className="rounded-xl border border-line px-3" onClick={() => setShow((value) => !value)}>{show ? "숨기기" : "보기"}</button>
          </div>
          <button type="button" disabled={busy || password.length === 0} onClick={onLogin} className="mt-3 w-full rounded-xl bg-teal px-4 py-3 font-medium text-white disabled:opacity-40">로그인</button>
          <button type="button" className="mt-3 text-sm text-navy underline" onClick={() => setResetOpen(true)}>*비밀번호 재설정</button>
        </div>
      )}
      {message ? <p className="mt-4 text-sm text-navy" role="status">{message}</p> : null}

      {denied ? (
        <div className="fixed inset-0 z-20 grid place-items-center bg-navy/40 px-4" role="alertdialog" aria-modal="true" aria-labelledby="denied-title">
          <div className="w-full max-w-sm rounded-2xl bg-card p-5 shadow-xl">
            <h2 id="denied-title" className="text-lg font-semibold">접근 불가입니다.</h2>
            <button type="button" className="mt-4 w-full rounded-xl bg-navy px-4 py-3 text-white" onClick={() => setDenied(false)}>확인</button>
          </div>
        </div>
      ) : null}

      {setupOpen ? (
        <Modal title="최초 로그인입니다. 비밀번호를 설정하세요." onClose={() => setSetupOpen(false)}>
          <SecretField label="관리자 비밀번호" value={adminToken} onChange={setAdminToken} autoComplete="off" />
          <SecretField label="새 비밀번호" value={nextPassword} onChange={setNextPassword} autoComplete="new-password" />
          <SecretField label="새 비밀번호 확인" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" />
          <button type="button" disabled={busy} onClick={onSetup} className="mt-4 w-full rounded-xl bg-teal px-4 py-3 font-medium text-white">비밀번호 설정</button>
        </Modal>
      ) : null}

      {resetOpen ? (
        <Modal title="비밀번호 재설정" onClose={() => setResetOpen(false)}>
          <label className="text-sm font-medium" htmlFor="proof-type">확인 방법</label>
          <select id="proof-type" value={proofType} onChange={(event) => setProofType(event.target.value as Proof)} className="mt-2 w-full rounded-xl border border-line px-3 py-3">
            <option value="CURRENT_PASSWORD">기존 비밀번호</option>
            <option value="RECOVERY_CODE">복구코드</option>
            <option value="ADMIN_TOKEN">관리자 비밀번호</option>
          </select>
          <SecretField label={proofType === "RECOVERY_CODE" ? "복구코드" : proofType === "ADMIN_TOKEN" ? "관리자 비밀번호" : "기존 비밀번호"} value={proof} onChange={setProof} autoComplete={proofType === "CURRENT_PASSWORD" ? "current-password" : "off"} />
          <SecretField label="새 비밀번호" value={nextPassword} onChange={setNextPassword} autoComplete="new-password" />
          <SecretField label="새 비밀번호 확인" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" />
          <button type="button" disabled={busy} onClick={onReset} className="mt-4 w-full rounded-xl bg-teal px-4 py-3 font-medium text-white">비밀번호 변경</button>
        </Modal>
      ) : null}

      {codes ? (
        <Modal title="복구코드를 안전한 곳에 저장하세요">
          <p className="text-sm leading-6 text-muted">이 코드는 지금만 표시됩니다. 앱에서 다시 원문을 볼 수 없습니다.</p>
          <textarea readOnly value={codes.join("\n")} className="mt-3 h-40 w-full rounded-xl border border-line p-3" />
          <button type="button" className="mt-3 w-full rounded-xl border border-line px-4 py-3" onClick={downloadCodes}>파일로 저장</button>
          <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={savedCodes} onChange={(event) => setSavedCodes(event.target.checked)} />복구코드를 저장했습니다</label>
          <button type="button" disabled={!savedCodes} className="mt-3 w-full rounded-xl bg-navy px-4 py-3 text-white disabled:opacity-40" onClick={() => { setCodes(null); setStep("password"); }}>로그인 화면으로</button>
        </Modal>
      ) : null}
    </div>
  );
}

function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose?: () => void }) {
  return (
    <div className="fixed inset-0 z-20 grid place-items-center bg-navy/40 px-4" role="dialog" aria-modal="true">
      <div className="max-h-[90vh] w-full max-w-md overflow-auto rounded-2xl bg-card p-5 shadow-xl">
        <h2 className="text-lg font-semibold text-navy">{title}</h2>
        <div className="mt-4">{children}</div>
        {onClose ? <button type="button" className="mt-3 text-sm text-muted" onClick={onClose}>닫기</button> : null}
      </div>
    </div>
  );
}

function SecretField({ label, value, onChange, autoComplete }: { label: string; value: string; onChange: (value: string) => void; autoComplete: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <label className="mt-3 block text-sm font-medium">
      {label}
      <span className="mt-2 flex gap-2">
        <input type={visible ? "text" : "password"} autoComplete={autoComplete} value={value} onChange={(event) => onChange(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-line px-3 py-3" />
        <button type="button" className="rounded-xl border border-line px-3" onClick={() => setVisible((item) => !item)}>{visible ? "숨기기" : "보기"}</button>
      </span>
    </label>
  );
}
