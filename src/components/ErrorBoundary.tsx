import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';
import { FIREBASE_PROJECT_ID, FIRESTORE_DATABASE_ID } from '../firebase';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isQuotaError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
    isQuotaError: false,
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const raw = error?.message || '';
    const isQuotaError = raw.includes('Quota exceeded');
    let friendly = 'เกิดข้อผิดพลาดในการเชื่อมต่อฐานข้อมูล กรุณาลองใหม่อีกครั้ง';
    if (isQuotaError) {
      friendly =
        'โควตาการใช้งาน Firebase รายวันเต็มชั่วคราว (รีเซ็ตใหม่วันถัดไปเวลาเที่ยงคืน Pacific)';
    } else if (raw.includes('permission-denied') || raw.includes('Missing or insufficient permissions')) {
      friendly = 'บัญชีนี้ไม่มีสิทธิ์เข้าถึงข้อมูลส่วนนี้ กรุณาเข้าสู่ระบบด้วยบัญชีผู้ดูแลร้าน';
    }
    return {
      hasError: true,
      message: friendly,
      isQuotaError,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('App ErrorBoundary caught:', error, errorInfo);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const quotaUrl = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/firestore/databases/${FIRESTORE_DATABASE_ID}/data?openUpgradeDialog=true`;

    return (
      <div className="min-h-screen bg-surface text-on-surface flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl bg-surface-lowest border border-outline-variant p-6 flex flex-col gap-4 text-center">
          <div className="mx-auto w-12 h-12 rounded-full bg-error-container text-error flex items-center justify-center">
            <AlertCircle className="w-6 h-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-on-surface">ขออภัย เกิดข้อผิดพลาด</h1>
            <p className="text-sm text-on-surface-variant mt-1.5 leading-relaxed">
              {this.state.message}
            </p>
            {this.state.isQuotaError && (
              <p className="text-xs text-primary mt-2 break-all">{quotaUrl}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mx-auto min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>โหลดหน้าใหม่</span>
          </button>
        </div>
      </div>
    );
  }
}
