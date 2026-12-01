import { LoginForm } from "@/features/auth/components/login-form";

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <section className="w-full max-w-md rounded-2xl border bg-white p-8 text-slate-900 shadow-sm">
        <h1 className="text-2xl font-semibold">Administrator sign in</h1>

        <p className="mb-8 mt-2 text-sm text-slate-600">
          Manage your hotels and guest reviews.
        </p>

        <LoginForm />
      </section>
    </main>
  );
}