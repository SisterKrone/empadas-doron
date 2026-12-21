import { HttpException, HttpStatus } from '@nestjs/common';

interface AttemptWindow {
  attempts: number;
  expiresAt: number;
}

/** Limits failures for both an account at an IP and the IP as a whole. */
export class LoginAttempts {
  private readonly windows: Map<string, AttemptWindow> = new Map();
  private readonly windowMilliseconds: number = 15 * 60_000;
  private readonly maximumWindows: number = 2_048;

  begin(ip: string, username: string): () => void {
    const now: number = Date.now();
    for (const [key, window] of this.windows) {
      if (window.expiresAt <= now) this.windows.delete(key);
    }

    const accountKey: string = `account:${ip}:${username}`;
    const ipKey: string = `ip:${ip}`;
    const accountWindow: AttemptWindow | undefined =
      this.windows.get(accountKey);
    const ipWindow: AttemptWindow | undefined = this.windows.get(ipKey);
    const newWindows: number = Number(!accountWindow) + Number(!ipWindow);

    if (
      (accountWindow?.attempts ?? 0) >= 8 ||
      (ipWindow?.attempts ?? 0) >= 40 ||
      this.windows.size + newWindows > this.maximumWindows
    ) {
      throw new HttpException(
        'Muitas tentativas de acesso. Tente novamente mais tarde.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const reserve = (
      key: string,
      existing: AttemptWindow | undefined,
    ): AttemptWindow => {
      const window: AttemptWindow = existing ?? {
        attempts: 0,
        expiresAt: now + this.windowMilliseconds,
      };
      window.attempts += 1;
      this.windows.set(key, window);
      return window;
    };

    const ipReservation: AttemptWindow = reserve(ipKey, ipWindow);
    const accountReservation: AttemptWindow = reserve(
      accountKey,
      accountWindow,
    );

    // Successful authentication removes its own reservation. Failed and pending
    // requests share the window, so concurrent requests cannot bypass the limit.
    return (): void => {
      this.release(ipKey, ipReservation);
      this.release(accountKey, accountReservation);
    };
  }

  private release(key: string, reservation: AttemptWindow): void {
    if (this.windows.get(key) !== reservation) return;
    reservation.attempts -= 1;
    if (reservation.attempts === 0) this.windows.delete(key);
  }
}
