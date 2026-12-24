import { FormEvent, useEffect, useState } from 'react';
import { Loader2, Lock, ShieldCheck } from 'lucide-react';
import { Modal } from './Modal';
import {
  fetchMobileAdminStatus,
  loginMobileAdmin,
  setupMobileAdminPassword,
} from '../utils/mobileAdmin';

interface MobileAdminModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, mode: 'setup' | 'login') => void;
}

export function MobileAdminModal({ open, onClose, onAuthenticated }: MobileAdminModalProps) {
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setPassword('');
      setConfirmPassword('');
      setError(null);
      return;
    }

    let cancelled = false;
    setLoadingStatus(true);
    setError(null);
    fetchMobileAdminStatus()
      .then((status) => {
        if (!cancelled) {
          setConfigured(status.configured);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setConfigured(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingStatus(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = password.trim();
    if (!trimmed) {
      setError('กรุณากรอกรหัสผ่าน');
      return;
    }

    if (!configured) {
      if (trimmed.length < 4) {
        setError('รหัสผ่านต้องมีอย่างน้อย 4 ตัวอักษร');
        return;
      }
      if (trimmed !== confirmPassword.trim()) {
        setError('รหัสผ่านทั้งสองช่องไม่ตรงกัน');
        return;
      }
    }

    setSubmitting(true);
    setError(null);
    try {
      const result = configured
        ? await loginMobileAdmin(trimmed)
        : await setupMobileAdminPassword(trimmed);
      setPassword('');
      setConfirmPassword('');
      onAuthenticated(result.token, configured ? 'login' : 'setup');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เข้าสู่ระบบไม่สำเร็จ');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={configured ? 'เข้าสู่ระบบแอดมินมือถือ' : 'ตั้งรหัสผ่านแอดมินมือถือครั้งแรก'}
      subtitle={
        configured
          ? 'กรอกรหัสผ่านร้านเพื่อเข้าดูสถานะยอดขาย ออเดอร์ และโต๊ะ'
          : 'กำหนดรหัสผ่านสำหรับปลดล็อกโหมดแอดมินมือถือ (ตั้งได้ครั้งเดียว)'
      }
      maxWidthClass="max-w-sm"
    >
      {loadingStatus ? (
        <div className="py-8 flex flex-col items-center justify-center gap-2 text-on-surface-variant">
          <Loader2 className="w-6 h-6 animate-spin text-primary" aria-hidden="true" />
          <p className="text-sm">กำลังตรวจสอบสถานะระบบ...</p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="rounded-lg bg-surface-low border border-outline-variant/65 p-3 flex items-start gap-2.5">
            {configured ? (
              <Lock className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-success shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <p className="text-xs text-on-surface-variant leading-relaxed">
              {configured
                ? 'ระบบตรวจสอบรหัสผ่านบนเซิร์ฟเวอร์โดยตรง และจะไม่เก็บรหัสผ่านไว้ในเครื่องนี้'
                : 'ยังไม่ได้ตั้งค่ารหัสผ่านในเซิร์ฟเวอร์ กรุณากำหนดรหัสผ่านครั้งแรกเพื่อเปิดใช้งานโหมดดูสถานะบนมือถือ'}
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="mobile-admin-password" className="text-sm font-semibold text-on-surface">
              รหัสผ่าน
            </label>
            <input
              id="mobile-admin-password"
              type="password"
              autoFocus
              autoComplete={configured ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(null);
              }}
              placeholder="กรอกรหัสผ่านแอดมิน"
              className="rounded-lg border border-outline-variant bg-surface-lowest px-3.5 py-2.5 text-sm text-on-surface focus:border-primary"
            />
          </div>

          {!configured && (
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="mobile-admin-password-confirm"
                className="text-sm font-semibold text-on-surface"
              >
                ยืนยันรหัสผ่าน
              </label>
              <input
                id="mobile-admin-password-confirm"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setError(null);
                }}
                placeholder="กรอกรหัสผ่านอีกครั้ง"
                className="rounded-lg border border-outline-variant bg-surface-lowest px-3.5 py-2.5 text-sm text-on-surface focus:border-primary"
              />
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs font-semibold text-error">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-lg border border-outline-variant text-on-surface text-sm font-semibold hover:bg-surface-container transition-colors cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container disabled:opacity-50 transition-colors cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              <span>{configured ? 'เข้าสู่ระบบ' : 'บันทึกรหัสผ่าน'}</span>
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
