import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../../../core/auth/auth.service';
import { LoggerService } from '../../../../core/services/logger.service';
import { AuthUser, LoginChallengeResponse } from '../../../../core/models/auth.model';
import { LoginFormComponent } from '../../components/login-form/login-form.component';

@Component({
  selector: 'app-login-page',
  standalone: true,
  imports: [LoginFormComponent, FormsModule],
  templateUrl: './login-page.component.html',
  styleUrl: './login-page.component.scss',
})
export class LoginPageComponent {
  private readonly CONTEXT = 'LoginPage';

  isLoading = false;
  errorMessage = '';
  infoMessage = '';

  challenge: LoginChallengeResponse | null = null;
  code = '';

  constructor(
    private authService: AuthService,
    private router: Router,
    private logger: LoggerService,
  ) {}

  onLogin(credentials: { email: string; password: string }): void {
    this.isLoading = true;
    this.errorMessage = '';
    this.infoMessage = '';

    this.authService.login(credentials.email, credentials.password).subscribe({
      next: res => {
        this.isLoading = false;
        if ('twoFactorRequired' in res) {
          this.challenge = res;
          this.code = '';
          return;
        }
        this.finishLogin(res);
      },
      error: err => {
        this.logger.error(this.CONTEXT, 'Login failed', err);
        this.isLoading = false;
        this.errorMessage =
          err?.status === 401 ? 'Credenciales incorrectas.'
          : err?.status === 429 ? 'Demasiados intentos. Espera un minuto e inténtalo de nuevo.'
          : this.backendMessage(err) ?? 'Error al conectar con el servidor.';
      },
    });
  }

  onVerifyCode(): void {
    if (!this.challenge || !/^\d{6}$/.test(this.code.trim())) {
      this.errorMessage = 'Ingresa el código de 6 dígitos que te llegó al email.';
      return;
    }
    this.isLoading = true;
    this.errorMessage = '';
    this.infoMessage = '';

    this.authService.verifyLoginCode(this.challenge.challengeId, this.code.trim()).subscribe({
      next: user => {
        this.isLoading = false;
        this.finishLogin(user);
      },
      error: err => {
        this.isLoading = false;
        const msg = this.backendMessage(err) ?? 'No se pudo verificar el código.';
        this.errorMessage = msg;
        // Código vencido o bloqueado: hay que partir de nuevo con email y contraseña
        if (/expir|intentos/i.test(msg)) this.challenge = null;
      },
    });
  }

  onResendCode(): void {
    if (!this.challenge) return;
    this.errorMessage = '';
    this.infoMessage = '';
    this.authService.resendLoginCode(this.challenge.challengeId).subscribe({
      next: () => (this.infoMessage = `Te enviamos un código nuevo a ${this.challenge?.emailHint}.`),
      error: err => (this.errorMessage = this.backendMessage(err) ?? 'No se pudo reenviar el código.'),
    });
  }

  onBack(): void {
    this.challenge = null;
    this.code = '';
    this.errorMessage = '';
    this.infoMessage = '';
  }

  private finishLogin(user: AuthUser): void {
    if (user.role !== 'ADMIN' && user.role !== 'SUPPORT') {
      this.logger.warn(this.CONTEXT, `Blocked login for role: ${user.role}`);
      this.errorMessage = 'Acceso restringido a administradores.';
      this.authService.logout();
      return;
    }
    this.router.navigate(['/dashboard']);
  }

  private backendMessage(err: any): string | null {
    const msg = err?.error?.message;
    if (Array.isArray(msg)) return msg.join(', ');
    return typeof msg === 'string' ? msg : null;
  }
}
