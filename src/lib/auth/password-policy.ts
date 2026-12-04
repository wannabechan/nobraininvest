const COMMON_PASSWORDS = new Set([
  "password",
  "password1",
  "password123",
  "123456789012345",
  "1234567890123456",
  "qwertyuiopasdfg",
  "qwertyuiopasdfgh",
  "letmeinplease1",
  "iloveyouforever",
  "adminadminadmin",
  "welcomewelcome1",
  "changemeplease1",
  "correct horse battery staple",
  "비밀번호비밀번호비밀번호",
  "nobraininvest123",
]);

export type PasswordPolicyResult = { ok: true } | { ok: false; message: string };

export function codePointLength(value: string): number {
  return Array.from(value).length;
}

export function checkPasswordPolicy(password: string, email?: string): PasswordPolicyResult {
  const characters = codePointLength(password);
  const bytes = Buffer.byteLength(password, "utf8");
  if (characters < 15) {
    return { ok: false, message: "비밀번호는 15자 이상이어야 합니다." };
  }
  if (characters > 128 || bytes > 512) {
    return { ok: false, message: "비밀번호는 128자, 512바이트를 넘길 수 없습니다. 잘리지 않고 거부됩니다." };
  }
  if (email && password.toLowerCase() === email.trim().toLowerCase()) {
    return { ok: false, message: "이메일과 같은 비밀번호는 사용할 수 없습니다." };
  }
  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    return { ok: false, message: "자주 쓰이는 비밀번호는 사용할 수 없습니다." };
  }
  return { ok: true };
}
