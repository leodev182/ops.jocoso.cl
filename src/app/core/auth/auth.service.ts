import { Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import { ApiService } from '../http/api.service';
import { LoggerService } from '../services/logger.service';
import { AuthUser, AuthResponse, AuthRefreshResponse, LoginChallengeResponse } from '../models/auth.model';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly CONTEXT = 'AuthService';
  private readonly REFRESH_KEY = 'ops_refresh_token';

  private currentUserSubject = new BehaviorSubject<AuthUser | null>(null);
  readonly currentUser$ = this.currentUserSubject.asObservable();

  private _accessToken: string | null = null;

  constructor(
    private api: ApiService,
    private router: Router,
    private logger: LoggerService,
  ) {}

  get token(): string | null {
    return this._accessToken;
  }

  isAuthenticated(): boolean {
    return !!this._accessToken && !!this.currentUserSubject.value;
  }

  // Called by APP_INITIALIZER to restore session on page reload
  tryRestoreSession(): Promise<void> {
    const refreshToken = localStorage.getItem(this.REFRESH_KEY);
    if (!refreshToken) return Promise.resolve();

    return this.api
      .post<AuthRefreshResponse>('/auth/refresh', { refreshToken })
      .pipe(
        tap(res => this.applyTokens(res.accessToken, res.refreshToken)),
        catchError(err => {
          this.logger.warn(this.CONTEXT, 'Failed to restore session', err);
          localStorage.removeItem(this.REFRESH_KEY);
          return of(null);
        }),
        map(() => undefined as void),
      )
      .toPromise() as Promise<void>;
  }

  // Las cuentas del panel reciben un código por email: en ese caso no hay tokens todavía
  login(email: string, password: string): Observable<AuthUser | LoginChallengeResponse> {
    return this.api.post<AuthRefreshResponse | LoginChallengeResponse>('/auth/login', { email, password }).pipe(
      map(res => {
        if ('twoFactorRequired' in res) {
          this.logger.info(this.CONTEXT, 'Login requiere código de email');
          return res;
        }
        return this.completeLogin(res);
      }),
    );
  }

  verifyLoginCode(challengeId: string, code: string): Observable<AuthUser> {
    return this.api.post<AuthRefreshResponse>('/auth/login/verify', { challengeId, code }).pipe(
      map(res => this.completeLogin(res)),
    );
  }

  resendLoginCode(challengeId: string): Observable<void> {
    return this.api.post<{ sent: true }>('/auth/login/resend', { challengeId }).pipe(map(() => undefined));
  }

  private completeLogin(res: AuthRefreshResponse): AuthUser {
    this.applyTokens(res.accessToken, res.refreshToken);
    const user = this.currentUserSubject.value!;
    this.logger.info(this.CONTEXT, `Login OK — role: ${user.role}`);
    return user;
  }

  refresh(): Observable<void> {
    const refreshToken = localStorage.getItem(this.REFRESH_KEY);
    if (!refreshToken) {
      this.clearSession();
      this.router.navigate(['/login']);
      return throwError(() => new Error('No refresh token'));
    }
    return this.api.post<AuthRefreshResponse>('/auth/refresh', { refreshToken }).pipe(
      tap(res => this.applyTokens(res.accessToken, res.refreshToken)),
      map(() => undefined as void),
    );
  }

  logout(): void {
    const refreshToken = localStorage.getItem(this.REFRESH_KEY);
    if (refreshToken && this._accessToken) {
      this.api.post('/auth/logout', { refreshToken }).subscribe({
        error: err => this.logger.warn(this.CONTEXT, 'Logout request failed', err),
      });
    }
    this.clearSession();
    this.router.navigate(['/login']);
  }

  private applyTokens(accessToken: string, refreshToken: string): void {
    this._accessToken = accessToken;
    localStorage.setItem(this.REFRESH_KEY, refreshToken);
    const payload = this.decodeJwt(accessToken);
    this.currentUserSubject.next({ id: payload.id, email: payload.email, role: payload.role });
  }

  private clearSession(): void {
    this._accessToken = null;
    localStorage.removeItem(this.REFRESH_KEY);
    this.currentUserSubject.next(null);
  }

  private decodeJwt(token: string): { id: string; email: string; role: 'ADMIN' | 'SUPPORT' | 'CUSTOMER' } {
    try {
      return JSON.parse(atob(token.split('.')[1]));
    } catch {
      this.logger.error(this.CONTEXT, 'Invalid JWT payload');
      throw new Error('Invalid token');
    }
  }
}
