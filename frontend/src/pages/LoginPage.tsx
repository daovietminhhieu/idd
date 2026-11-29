import { useState, type FormEvent } from "react";
import {
  Eye,
  EyeOff,
  LockKeyhole,
  UserRound,
  ArrowRight,
  LoaderCircle,
} from "lucide-react";

import { useAuthStore } from "../stores/auth";
import StainlessScene from "../components/StainlessScene";
import MistyMountainsBackground from "../components/MistyMountainsBackground";
import PwaInstallPrompt from "../components/PwaInstallPrompt";

import "./LoginPage.css";

export default function LoginPage() {
  const login = useAuthStore((state) => state.login);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!username.trim() || !password) {
      setErrorMessage(
        "Vui lòng nhập tên đăng nhập và mật khẩu để tiếp tục.",
      );
      return;
    }

    setIsSubmitting(true);
    setErrorMessage("");

    try {
      await login({
        username: username.trim(),
        password,
      });
    } catch (error) {
      const response = (
        error as {
          response?: {
            data?: {
              error?: {
                message?: string;
              };
            };
          };
        }
      ).response;

      setErrorMessage(
        response?.data?.error?.message ||
          "Hiện chưa thể kết nối đến máy chủ. Vui lòng thử lại sau.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="login-screen">
      <MistyMountainsBackground />
      <StainlessScene variant="login" />
      <div className="login-decoration login-decoration-one" />
      <div className="login-decoration login-decoration-two" />

      <section className="login-container">
        <div className="login-brand">
          <div className="login-brand-mark">
            <img className="brand-icon" src="/inoxdiepduong.svg" alt="" />
          </div>

          <div>
            <strong>INOXDIEPDUONG</strong>
            <span>Quản lý kho và vật phẩm</span>
          </div>
        </div>

        <div className="login-content">
          <div className="login-heading">
            <span className="login-eyebrow">CỔNG ĐĂNG NHẬP NỘI BỘ</span>

            <h1>Chào mừng bạn trở lại</h1>

            <p>
              Đăng nhập để tiếp tục quản lý vật phẩm và theo dõi hoạt động kho.
            </p>
          </div>

          <form className="login-form" onSubmit={handleSubmit}>
            <div className="login-field">
              <label htmlFor="username">Tên đăng nhập</label>

              <div className="login-input-wrapper">
                <UserRound size={18} />

                <input
                  id="username"
                  type="text"
                  placeholder="Nhập tên đăng nhập"
                  autoComplete="username"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  disabled={isSubmitting}
                  autoFocus
                />
              </div>
            </div>

            <div className="login-field">
              <label htmlFor="password">Mật khẩu</label>

              <div className="login-input-wrapper">
                <LockKeyhole size={18} />

                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Nhập mật khẩu"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={isSubmitting}
                />

                <button
                  type="button"
                  className="password-toggle"
                  title={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {errorMessage && (
              <div className="login-error" role="alert">
                {errorMessage}
              </div>
            )}

            <button
              type="submit"
              className="login-submit"
              title="Đăng nhập vào hệ thống"
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <>
                  <LoaderCircle className="login-spinner" size={19} />
                  Đang đăng nhập...
                </>
              ) : (
                <>
                  Đăng nhập
                  <ArrowRight size={18} />
                </>
              )}
            </button>
          </form>

          <div className="login-security-note">
            <LockKeyhole size={15} />
            <span>Đăng nhập bằng tài khoản nội bộ được cấp cho bạn.</span>
          </div>
        </div>

        <footer className="login-footer">
          <span>INOXDIEPDUONG</span>
          <span>Hệ thống quản lý kho nội bộ</span>
        </footer>
      </section>
        <PwaInstallPrompt />
    </main>
  );
}
