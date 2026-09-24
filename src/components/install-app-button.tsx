import { useEffect, useState } from "react";
import { Download, Share, PlusSquare, MoreVertical } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type Mode = "hidden" | "native" | "ios" | "desktop";

function isStandalone() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    // @ts-expect-error iOS Safari only
    window.navigator.standalone === true
  );
}

function detectPlatform() {
  const ua = navigator.userAgent;
  const iOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const safari = /^((?!chrome|android|crios|fxios|edg).)*safari/i.test(ua);
  const desktop = !/Android|iPad|iPhone|iPod|Mobile/i.test(ua);
  return { iOS, safari, desktop };
}

export function InstallAppButton({ className }: { className?: string }) {
  const [mode, setMode] = useState<Mode>("hidden");
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (isStandalone() || localStorage.getItem("app-installed") === "1") return;

    const { iOS, safari, desktop } = detectPlatform();
    if (iOS) setMode("ios");
    else if (desktop && safari) setMode("desktop");

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as BeforeInstallPromptEvent);
      setMode("native");
    };
    const onInstalled = () => {
      localStorage.setItem("app-installed", "1");
      setMode("hidden");
      setOpen(false);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    const mq = window.matchMedia("(display-mode: standalone)");
    mq.addEventListener?.("change", onInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      mq.removeEventListener?.("change", onInstalled);
    };
  }, []);

  if (mode === "hidden") return null;

  async function handleClick() {
    if (mode === "native" && prompt) {
      await prompt.prompt();
      const { outcome } = await prompt.userChoice;
      setPrompt(null);
      if (outcome === "accepted") {
        localStorage.setItem("app-installed", "1");
        setMode("hidden");
      }
      return;
    }
    setOpen(true);
  }

  const { iOS } = typeof navigator === "undefined" ? { iOS: false } : detectPlatform();

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          className ??
          "inline-flex shrink-0 items-center gap-2 rounded-lg border border-input bg-background px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent"
        }
      >
        <Download className="h-4 w-4 shrink-0" />
        ثبّت التطبيق
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir="rtl" className="text-right">
          <DialogHeader>
            <DialogTitle className="text-right">تثبيت التطبيق</DialogTitle>
            <DialogDescription className="text-right">
              خطوات بسيطة لإضافة التطبيق كأيقونة على جهازك.
            </DialogDescription>
          </DialogHeader>

          {iOS ? (
            <ol className="space-y-3 text-sm">
              <li className="flex items-center gap-2">
                <Share className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span>1. اضغط زر «مشاركة» في شريط المتصفح.</span>
              </li>
              <li className="flex items-center gap-2">
                <PlusSquare className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span>2. اختر «إضافة إلى الشاشة الرئيسية».</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="text-muted-foreground">3.</span>
                <span>اضغط «إضافة» — هتلاقي أيقونة التطبيق على الشاشة.</span>
              </li>
            </ol>
          ) : (
            <ol className="space-y-3 text-sm">
              <li className="flex items-center gap-2">
                <MoreVertical className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span>1. افتح قائمة المتصفح من أعلى الشاشة.</span>
              </li>
              <li className="flex items-center gap-2">
                <PlusSquare className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span>2. اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="text-muted-foreground">3.</span>
                <span>وافق على التثبيت — هيفتح بعد كده كتطبيق مستقل.</span>
              </li>
            </ol>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
