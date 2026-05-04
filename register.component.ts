import { Component, OnInit, OnDestroy } from '@angular/core';
import {
  FormBuilder, FormGroup, Validators, AbstractControl,
  ValidationErrors, ValidatorFn
} from '@angular/forms';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { AuthService } from '../../../core/services/auth.service';
import { GeoPoint } from '../../../core/models';

@Component({
  selector: 'app-register',
  templateUrl: './register.component.html',
  styleUrls: ['./register.component.scss']
})
export class RegisterComponent implements OnInit, OnDestroy {
  step = 1;
  totalSteps = 4;
  form!: FormGroup;
  loading = false;
  error = '';
  locationLoading = false;
  detectedLocation: GeoPoint | null = null;
  profileCompleteness = 0;
  showPassword = false;
  showConfirmPassword = false;

  private destroy$ = new Subject<void>();

  steps = [
    { label: 'Account', icon: 'person' },
    { label: 'Verify', icon: 'verified' },
    { label: 'Location', icon: 'location_on' },
    { label: 'Profile', icon: 'account_circle' }
  ];

  constructor(
    private fb: FormBuilder,
    private authService: AuthService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.buildForm();
    this.trackCompleteness();
    this.detectLocation();
  }

  private buildForm(): void {
    this.form = this.fb.group({
      // Step 1 - Account
      firstName: ['', [Validators.required, Validators.minLength(2)]],
      lastName: ['', [Validators.required, Validators.minLength(2)]],
      email: ['', [Validators.required, Validators.email]],
      phone: ['', [Validators.required, Validators.pattern(/^\+?[\d\s\-().]{7,20}$/)]],
      password: ['', [
        Validators.required,
        Validators.minLength(8),
        this.passwordStrengthValidator()
      ]],
      confirmPassword: ['', Validators.required],

      // Step 2 - Verification
      emailCode: [''],
      phoneCode: [''],

      // Step 3 - Location
      street: ['', Validators.required],
      city: ['', Validators.required],
      state: ['', Validators.required],
      zipCode: ['', [Validators.required, Validators.pattern(/^\d{5}(-\d{4})?$/)]],
      latitude: [null],
      longitude: [null],
      showApproximateLocation: [true],

      // Step 4 - Profile
      emergencyContactName: [''],
      emergencyContactPhone: [''],
      acceptedTerms: [false, Validators.requiredTrue]
    }, { validators: this.passwordMatchValidator() });
  }

  private passwordStrengthValidator(): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      const value = control.value as string;
      if (!value) return null;
      const hasUpper = /[A-Z]/.test(value);
      const hasLower = /[a-z]/.test(value);
      const hasNumber = /\d/.test(value);
      const hasSpecial = /[!@#$%^&*(),.?":{}|<>]/.test(value);
      const valid = hasUpper && hasLower && hasNumber && hasSpecial;
      return valid ? null : { passwordStrength: { hasUpper, hasLower, hasNumber, hasSpecial } };
    };
  }

  private passwordMatchValidator(): ValidatorFn {
    return (group: AbstractControl): ValidationErrors | null => {
      const pass = group.get('password')?.value;
      const confirm = group.get('confirmPassword')?.value;
      return pass === confirm ? null : { passwordMismatch: true };
    };
  }

  get passwordStrength(): number {
    const value = this.form.get('password')?.value ?? '';
    let score = 0;
    if (value.length >= 8) score++;
    if (/[A-Z]/.test(value)) score++;
    if (/[a-z]/.test(value)) score++;
    if (/\d/.test(value)) score++;
    if (/[!@#$%^&*()]/.test(value)) score++;
    return score;
  }

  get passwordStrengthLabel(): string {
    const s = this.passwordStrength;
    if (s <= 1) return 'Weak';
    if (s <= 2) return 'Fair';
    if (s <= 3) return 'Good';
    if (s <= 4) return 'Strong';
    return 'Very Strong';
  }

  get passwordStrengthClass(): string {
    const s = this.passwordStrength;
    if (s <= 1) return 'weak';
    if (s <= 2) return 'fair';
    if (s <= 3) return 'good';
    return 'strong';
  }

  private trackCompleteness(): void {
    this.form.valueChanges.pipe(takeUntil(this.destroy$)).subscribe(() => {
      let filled = 0;
      const required = ['firstName', 'lastName', 'email', 'phone', 'password', 'city', 'state', 'zipCode'];
      required.forEach(f => { if (this.form.get(f)?.value) filled++; });
      const optional = ['emergencyContactName', 'emergencyContactPhone'];
      optional.forEach(f => { if (this.form.get(f)?.value) filled += 0.5; });
      this.profileCompleteness = Math.min(100, Math.round((filled / required.length) * 72));
    });
  }

  detectLocation(): void {
    if (!navigator.geolocation) return;
    this.locationLoading = true;
    navigator.geolocation.getCurrentPosition(
      pos => {
        this.detectedLocation = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
        this.form.patchValue({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
        this.locationLoading = false;
      },
      () => { this.locationLoading = false; }
    );
  }

  nextStep(): void {
    if (this.step < this.totalSteps) this.step++;
  }

  prevStep(): void {
    if (this.step > 1) this.step--;
  }

  isStepValid(s: number): boolean {
    const stepFields: Record<number, string[]> = {
      1: ['firstName', 'lastName', 'email', 'phone', 'password', 'confirmPassword'],
      2: [],
      3: ['city', 'state', 'zipCode'],
      4: ['acceptedTerms']
    };
    return (stepFields[s] || []).every(f => this.form.get(f)?.valid);
  }

  submit(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.loading = true;
    this.error = '';
    const v = this.form.value;
    this.authService.register({
      firstName: v.firstName,
      lastName: v.lastName,
      email: v.email,
      password: v.password,
      phone: v.phone,
      address: { street: v.street, city: v.city, state: v.state, zipCode: v.zipCode, country: 'US' },
      emergencyContact: v.emergencyContactName
        ? { name: v.emergencyContactName, phone: v.emergencyContactPhone }
        : undefined,
      location: { latitude: v.latitude ?? 0, longitude: v.longitude ?? 0 },
      acceptedTerms: v.acceptedTerms
    }).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => this.router.navigate(['/dashboard']),
      error: err => { this.error = err.error?.message ?? 'Registration failed'; this.loading = false; }
    });
  }

  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
}
