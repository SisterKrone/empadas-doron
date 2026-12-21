import {
  randomBytes,
  scrypt,
  timingSafeEqual,
  type ScryptOptions,
} from 'node:crypto';

const keyLength: number = 64;
const saltLength: number = 16;
const cost: number = 32_768;
const blockSize: number = 8;
const parallelization: number = 3;
const scryptOptions: ScryptOptions = {
  N: cost,
  r: blockSize,
  p: parallelization,
  maxmem: 64 * 1024 * 1024,
};
const hashPrefix: string = ['scrypt', cost, blockSize, parallelization].join(
  '$',
);
const hexadecimal: RegExp = /^[0-9a-f]+$/;

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise<Buffer>(
    (resolve: (key: Buffer) => void, reject: (error: Error) => void): void => {
      scrypt(
        password,
        salt,
        keyLength,
        scryptOptions,
        (error: Error | null, key: Buffer): void => {
          if (error) reject(error);
          else resolve(key);
        },
      );
    },
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt: Buffer = randomBytes(saltLength);
  const key: Buffer = await deriveKey(password, salt);
  return `${hashPrefix}$${salt.toString('hex')}$${key.toString('hex')}`;
}

export async function verifyPassword(
  password: string,
  hash: string | null,
): Promise<boolean> {
  if (hash === null) {
    // Mantém o mesmo custo de verificação para uma conta inexistente.
    await deriveKey(password, Buffer.alloc(saltLength));
    return false;
  }
  const parts: string[] = hash.split('$');
  if (
    parts.length !== 6 ||
    parts.slice(0, 4).join('$') !== hashPrefix ||
    parts[4].length !== saltLength * 2 ||
    parts[5].length !== keyLength * 2 ||
    !hexadecimal.test(parts[4]) ||
    !hexadecimal.test(parts[5])
  )
    return false;
  const salt: Buffer = Buffer.from(parts[4], 'hex');
  const expected: Buffer = Buffer.from(parts[5], 'hex');
  const actual: Buffer = await deriveKey(password, salt);
  return timingSafeEqual(actual, expected);
}

export function generateTemporaryPassword(): string {
  return randomBytes(18).toString('base64url');
}
