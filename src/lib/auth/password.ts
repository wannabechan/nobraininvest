import { hash, verify, type Options } from "@node-rs/argon2";

const options: Options = {
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  algorithm: 2,
};

export const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$E5mOgrzCWHdE4VySCoYisA$EdYeuLNH5e32A1sjU8Qz42xGbcnKRfoMaIMqS9q4nlg";

let active = 0;
const waiters: Array<() => void> = [];

async function withHashLimit<T>(work: () => Promise<T>): Promise<T> {
  if (active >= 2) {
    await new Promise<void>((resolve) => waiters.push(resolve));
  }
  active += 1;
  try {
    return await work();
  } finally {
    active -= 1;
    const next = waiters.shift();
    if (next) next();
  }
}

export function hashPassword(password: string): Promise<string> {
  return withHashLimit(() => hash(password, options));
}

export function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  return withHashLimit(() => verify(passwordHash, password, options));
}
