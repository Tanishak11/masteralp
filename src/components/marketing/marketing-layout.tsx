"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/features", label: "Features" },
  { href: "/for-professors", label: "For professors" },
  { href: "/for-students", label: "For students" },
  { href: "/pricing", label: "Pricing" },
  { href: "/security", label: "Security" },
];

export function MarketingLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="border-b border-border/60 sticky top-0 z-50 bg-background/80 backdrop-blur-lg">
        <div className="max-w-6xl mx-auto px-6 h-20 flex items-center justify-between">
          <Link href="/" className="flex items-center shrink-0">
            <img
              src="/logo-horizontal.png"
              alt="MasterAlp"
              width={600}
              height={327}
              className="h-14 w-auto"
            />
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "px-3 py-1.5 rounded-md text-sm font-medium transition-colors",
                    isActive
                      ? "text-foreground bg-muted"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className={cn(buttonVariants({ size: "sm" }))}
            >
              Get started
            </Link>
          </div>
        </div>

        {/* Mobile nav */}
        <nav className="md:hidden border-t border-border/60 overflow-x-auto">
          <div className="max-w-6xl mx-auto px-6 flex items-center gap-1 py-2">
            {NAV_ITEMS.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors",
                    isActive
                      ? "text-foreground bg-muted"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </nav>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-border/60 bg-muted/20 mt-20">
        <div className="max-w-6xl mx-auto px-6 py-12">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 mb-10">
            <div>
              <img src="/logo-horizontal.png" alt="MasterAlp" className="h-14 w-auto mb-3" />
              <p className="text-xs text-muted-foreground leading-relaxed">
                The adaptive learning engine for higher education.
              </p>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider mb-3">
                Product
              </p>
              <ul className="space-y-2">
                <FooterLink href="/features">Features</FooterLink>
                <FooterLink href="/pricing">Pricing</FooterLink>
                <FooterLink href="/security">Security</FooterLink>
                <FooterLink href="/contact">Contact sales</FooterLink>
              </ul>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider mb-3">
                Audience
              </p>
              <ul className="space-y-2">
                <FooterLink href="/for-professors">For professors</FooterLink>
                <FooterLink href="/for-students">For students</FooterLink>
              </ul>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider mb-3">
                Account
              </p>
              <ul className="space-y-2">
                <FooterLink href="/login">Sign in</FooterLink>
                <FooterLink href="/register">Create account</FooterLink>
              </ul>
            </div>
          </div>

          <div className="pt-8 border-t border-border/60 flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              &copy; {new Date().getFullYear()} MasterAlp. Adaptive learning for higher education.
            </p>
            <p className="text-xs text-muted-foreground">FERPA-compliant by design</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

function FooterLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <li>
      <Link
        href={href}
        className="text-xs text-muted-foreground hover:text-foreground transition-colors"
      >
        {children}
      </Link>
    </li>
  );
}
