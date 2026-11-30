import { ShieldCheck, GraduationCap, ClipboardCheck } from 'lucide-react';
import { UserRole } from '../types';

interface HeaderProps {
  role: UserRole;
  onRoleChange: (role: UserRole) => void;
  disableRoleSwitch?: boolean;
}

export function Header({ role, onRoleChange, disableRoleSwitch = false }: HeaderProps) {
  return (
    <header className="app-header">
      <div className="header-inner">
        <div className="brand">
          <div className="brand-icon">
            <ShieldCheck size={22} />
          </div>
          <div>
            <div className="brand-title">AegisMCQ</div>
            <div className="brand-subtitle">
              Privacy-First Online Exam &amp; Integrity Telemetry (No Camera / Mic / Screen Recording)
            </div>
          </div>
        </div>

        <div className="role-switcher" role="group" aria-label="User Role Switcher">
          <button
            type="button"
            className={`role-btn ${role === 'student' ? 'active' : ''}`}
            onClick={() => onRoleChange('student')}
            disabled={disableRoleSwitch}
          >
            <GraduationCap size={16} />
            Student View
          </button>
          <button
            type="button"
            className={`role-btn ${role === 'instructor' ? 'active' : ''}`}
            onClick={() => onRoleChange('instructor')}
            disabled={disableRoleSwitch}
          >
            <ClipboardCheck size={16} />
            Instructor View
          </button>
        </div>
      </div>
    </header>
  );
}
