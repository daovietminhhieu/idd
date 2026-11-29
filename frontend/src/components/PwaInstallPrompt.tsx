import { useEffect, useState } from "react";
import { Download, Smartphone, X } from "lucide-react";

import "./PwaInstallPrompt.css";

type InstallPlatform = "ios" | "android" | "other";
type InstallChoice = { outcome: "accepted" | "dismissed"; platform: string };

interface DeferredInstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<InstallChoice>;
}

function isDeferredInstallPrompt(
  event: Event,
): event is DeferredInstallPrompt {
  return typeof (event as Event & { prompt?: unknown }).prompt === "function";
}

function getInstallPlatform(): InstallPlatform {
  const { userAgent, platform, maxTouchPoints } = navigator;
  if (
    /iPhone|iPad|iPod/i.test(userAgent) ||
    (platform === "MacIntel" && maxTouchPoints > 1)
  ) {
    return "ios";
  }
  if (/Android/i.test(userAgent)) return "android";
  return "other";
}

function getMobileQuery() {
  return window.matchMedia("(max-width: 760px), (pointer: coarse)");
}

function isInstalledAsApp() {
  const navigatorWithStandalone = navigator as Navigator & {
    standalone?: boolean;
  };
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    navigatorWithStandalone.standalone === true
  );
}

export default function PwaInstallPrompt() {
  const [platform] = useState(getInstallPlatform);
  const [isMobile, setIsMobile] = useState(() => getMobileQuery().matches);
  const [isVisible, setIsVisible] = useState(() => {
    const mobile = getMobileQuery().matches;
    return mobile && !isInstalledAsApp();
  });
  const [installPrompt, setInstallPrompt] =
    useState<DeferredInstallPrompt | null>(null);
  const [showInstructions, setShowInstructions] = useState(false);
  const [installError, setInstallError] = useState("");

  useEffect(() => {
    const mobileQuery = getMobileQuery();

    const updateDeviceMode = () => {
      const mobile = mobileQuery.matches;
      setIsMobile(mobile);
      setIsVisible(mobile && !isInstalledAsApp());
    };
    const handleBeforeInstallPrompt = (event: Event) => {
      if (!isDeferredInstallPrompt(event)) return;
      event.preventDefault();
      setInstallPrompt(event);
    };

    mobileQuery.addEventListener("change", updateDeviceMode);
    window.addEventListener(
      "beforeinstallprompt",
      handleBeforeInstallPrompt,
    );

    return () => {
      mobileQuery.removeEventListener("change", updateDeviceMode);
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt,
      );
    };
  }, []);

  useEffect(() => {
    if (!showInstructions) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowInstructions(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [showInstructions]);

  const handleInstall = async () => {
    setInstallError("");
    if (!installPrompt) {
      setShowInstructions(true);
      return;
    }

    try {
      await installPrompt.prompt();
      const { outcome } = await installPrompt.userChoice;
      setInstallPrompt(null);
      if (outcome === "accepted") setIsVisible(false);
    } catch (error) {
      console.error("Unable to start the PWA installation prompt.", error);
      setInstallError("Chưa thể mở cài đặt. Hãy thử lại từ menu trình duyệt.");
    }
  };

  if (!isMobile || !isVisible) return null;

  const instructions =
    platform === "ios"
      ? [
          "Mở trang này bằng Safari.",
          "Chạm nút Chia sẻ (hình vuông có mũi tên hướng lên).",
          "Chọn “Thêm vào Màn hình chính”, rồi chạm “Thêm”.",
        ]
      : platform === "android"
        ? [
            "Mở menu ⋮ của Chrome.",
            "Chọn “Cài đặt ứng dụng” hoặc “Thêm vào màn hình chính”.",
            "Xác nhận “Cài đặt” hoặc “Thêm”.",
          ]
        : [
            "Mở menu của trình duyệt.",
            "Chọn “Cài đặt ứng dụng” hoặc “Thêm vào màn hình chính”.",
          ];

  return (
    <>
      <aside className="pwa-install-prompt" aria-label="Cài ứng dụng">
        <div className="pwa-install-prompt__icon">
          <Smartphone size={22} />
        </div>
        <div className="pwa-install-prompt__copy">
          <strong>Thêm ứng dụng vào màn hình chính</strong>
          <span>Mở INOXDIEPDUONG nhanh như một ứng dụng.</span>
        </div>
        <button
          type="button"
          className="pwa-install-prompt__close"
          onClick={() => setIsVisible(false)}
          aria-label="Đóng gợi ý cài đặt"
        >
          <X size={18} />
        </button>
        <button
          type="button"
          className="pwa-install-prompt__action"
          onClick={handleInstall}
        >
          <Download size={17} />
          {platform === "ios"
            ? "Cách cài trên iPhone"
            : installPrompt
              ? "Cài đặt ngay"
              : "Cách cài"}
        </button>
        {installError && (
          <p className="pwa-install-prompt__error" role="alert">
            {installError}
          </p>
        )}
      </aside>

      {showInstructions && (
        <div
          className="pwa-install-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setShowInstructions(false);
            }
          }}
        >
          <section
            className="pwa-install-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-title"
          >
            <header className="pwa-install-dialog__header">
              <div className="pwa-install-dialog__icon">
                <Smartphone size={22} />
              </div>
              <button
                type="button"
                className="pwa-install-prompt__close"
                onClick={() => setShowInstructions(false)}
                aria-label="Đóng hướng dẫn"
              >
                <X size={18} />
              </button>
            </header>
            <h2 id="pwa-install-title">Cài INOXDIEPDUONG</h2>
            <p className="pwa-install-dialog__description">
              {platform === "ios"
                ? "iPhone yêu cầu xác nhận thêm ứng dụng từ Safari."
                : "Thêm lối tắt ứng dụng vào màn hình chính của bạn."}
            </p>
            <ol>
              {instructions.map((instruction) => (
                <li key={instruction}>{instruction}</li>
              ))}
            </ol>
            <button
              type="button"
              className="pwa-install-dialog__done"
              onClick={() => setShowInstructions(false)}
            >
              Đã hiểu
            </button>
          </section>
        </div>
      )}
    </>
  );
}
