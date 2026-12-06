import React from 'react';
import { CheckCircle2, ShieldCheck, Layers, Award } from 'lucide-react';
import { Button, ModalShell } from './ui';

interface AcademicRulesHelpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AcademicRulesHelpModal: React.FC<AcademicRulesHelpModalProps> = ({
  isOpen,
  onClose,
}) => {
  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      icon={
        <span className="font-mono font-extrabold text-xs text-brand-red">
          SWN
        </span>
      }
      title="Quy tắc học vụ & Hướng dẫn tra cứu lộ trình"
      subtitle="Swinburne Vietnam (Cơ sở Đà Nẵng) · Dành cho Academic Staff"
      bodyClassName="p-6 max-h-[75vh] overflow-y-auto space-y-5 text-xs text-ink-secondary leading-relaxed"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Đã hiểu
        </Button>
      }
    >
      {/* Rule 1: Target Group */}
      <div className="space-y-1.5">
        <h3 className="font-bold text-sm text-ink-primary flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-status-completed" />
          <span>1. Phân loại sinh viên (Target Group vs Nhóm khác)</span>
        </h3>
        <p>
          Hệ thống tự động phân loại sinh viên dựa trên trạng thái (status) từ sheet{' '}
          <code className="text-ink-primary font-mono">Std. stt</code>:
        </p>
        <ul className="list-disc pl-5 space-y-1 text-ink-secondary">
          <li>
            <strong className="text-ink-primary">Nhóm TARGET:</strong> Sinh viên có trạng thái chứa các cụm từ{' '}
            <span className="font-semibold text-status-completed">INTAKE COURSE</span>,{' '}
            <span className="font-semibold text-status-studying">DEFER</span>,{' '}
            <span className="font-semibold text-status-warning">Waiting for B2</span>,{' '}
            <span className="font-semibold text-status-warning">Waiting for conditions</span>.
            Nhóm này được dựng <strong className="text-ink-primary">đầy đủ ma trận lộ trình chuẩn 9 kỳ</strong> theo đúng ngành và intake.
          </li>
          <li>
            <strong className="text-ink-primary">Nhóm KHÁC (DO, Graduated, Change campus...):</strong> Vẫn tra cứu được đầy đủ hồ sơ, bảng điểm transcript và tóm tắt môn học.
          </li>
        </ul>
      </div>

      {/* Rule 2: Prerequisite rule */}
      <div className="space-y-1.5 pt-3 border-t border-border-hairline">
        <h3 className="font-bold text-sm text-ink-primary flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-status-ne" />
          <span>2. Quy tắc môn đang học (Studying) khi xét Tiên quyết & CPS</span>
        </h3>
        <div className="p-3 bg-status-warning-bg rounded-[var(--radius-md)] border border-status-warning-border text-status-warning font-medium">
          ⚡ <strong>Quy tắc quan trọng:</strong> Khi đánh giá điều kiện tiên quyết (P), các môn đang học (<code>status = Studying / Enrolled / In Progress</code>) được <strong>giả định là sẽ Pass</strong>.
        </div>
        <ul className="list-disc pl-5 space-y-1 text-ink-secondary">
          <li>
            <strong className="text-ink-primary">Điều kiện môn học (UNIT):</strong> Môn đang Studying thỏa mãn điều kiện tiên quyết như đã hoàn thành.
          </li>
          <li>
            <strong className="text-ink-primary">Điều kiện tín chỉ (CPS):</strong> Khi kiểm tra yêu cầu tích lũy (ví dụ: <code>(P) 100 cps</code>), CPS của các môn đang Studying được <strong className="text-ink-primary">cộng gộp</strong> (effective CPS = earnedCPS + studyingCPS) để đánh giá khả năng đăng ký kỳ tới.
          </li>
          <li>
            <strong className="text-ink-primary">Hồ sơ thực tế:</strong> Vẫn hiển thị riêng biệt Earned CPS (thực tế đã Pass) và Studying CPS.
          </li>
        </ul>
      </div>

      {/* Rule 3: CPS Calculation */}
      <div className="space-y-1.5 pt-3 border-t border-border-hairline">
        <h3 className="font-bold text-sm text-ink-primary flex items-center gap-2">
          <Award className="w-4 h-4 text-status-elective" />
          <span>3. Quy tắc tính Tổng tín chỉ tích lũy (Earned CPS)</span>
        </h3>
        <p>
          Tổng tín chỉ CPS hiển thị trên hồ sơ chỉ cộng dồn các môn thuộc danh mục{' '}
          <strong className="text-ink-primary">CORE + MAJOR + ELECTIVE</strong> khi sinh viên đạt trạng thái{' '}
          <strong className="text-ink-primary">Pass hoặc Transfer</strong>.
        </p>
        <p className="text-ink-muted">
          *Các học phần Kỹ năng công dân toàn cầu (GC/GCED) và Thể chất (VOV/Vovinam) không cộng vào CPS chuyên ngành 300 tín chỉ.
        </p>
      </div>

      {/* Rule 4: Major to Sheet Mapping */}
      <div className="space-y-1.5 pt-3 border-t border-border-hairline">
        <h3 className="font-bold text-sm text-ink-primary flex items-center gap-2">
          <Layers className="w-4 h-4 text-ink-secondary" />
          <span>4. Bảng ánh xạ Ngành học &rarr; Sheet lộ trình</span>
        </h3>
        <div className="border border-border-hairline rounded-[var(--radius-md)] overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-surface-subtle text-ink-secondary font-semibold border-b border-border-hairline">
              <tr>
                <th className="py-2 px-3">Gợi ý trong dữ liệu</th>
                <th className="py-2 px-3">Mã Sheet</th>
                <th className="py-2 px-3">Tên chương trình</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline font-mono">
              <tr>
                <td className="py-1.5 px-3 font-sans text-ink-primary">Computer Science + AI</td>
                <td className="py-1.5 px-3 font-bold text-brand-red">CS-AI</td>
                <td className="py-1.5 px-3 font-sans">Artificial Intelligence</td>
              </tr>
              <tr>
                <td className="py-1.5 px-3 font-sans text-ink-primary">Computer Science + SD</td>
                <td className="py-1.5 px-3 font-bold text-brand-red">CS-SD</td>
                <td className="py-1.5 px-3 font-sans">Software Development</td>
              </tr>
              <tr>
                <td className="py-1.5 px-3 font-sans text-ink-primary">Media + Social Media</td>
                <td className="py-1.5 px-3 font-bold text-brand-red">MCMN-SM</td>
                <td className="py-1.5 px-3 font-sans">Social Media</td>
              </tr>
              <tr>
                <td className="py-1.5 px-3 font-sans text-ink-primary">Media + Public Relations / PR</td>
                <td className="py-1.5 px-3 font-bold text-brand-red">MCMN-PR</td>
                <td className="py-1.5 px-3 font-sans">Public Relations</td>
              </tr>
              <tr>
                <td className="py-1.5 px-3 font-sans text-ink-primary">Business + Marketing</td>
                <td className="py-1.5 px-3 font-bold text-brand-red">BUS-MKT</td>
                <td className="py-1.5 px-3 font-sans">Marketing</td>
              </tr>
              <tr>
                <td className="py-1.5 px-3 font-sans text-ink-primary">Business + International Business</td>
                <td className="py-1.5 px-3 font-bold text-brand-red">BUS-IB</td>
                <td className="py-1.5 px-3 font-sans">International Business</td>
              </tr>
              <tr>
                <td className="py-1.5 px-3 font-sans text-ink-primary">Business + Analytics / Administration</td>
                <td className="py-1.5 px-3 font-bold text-brand-red">BUS-BA</td>
                <td className="py-1.5 px-3 font-sans">Business Administration</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Rule 5: Intake Mapping */}
      <div className="space-y-1.5 pt-3 border-t border-border-hairline">
        <h3 className="font-bold text-sm text-ink-primary">
          5. Quy chuẩn mùa học & Block Intake
        </h3>
        <ul className="list-disc pl-5 space-y-1 text-ink-secondary">
          <li><strong className="text-ink-primary">Fall (Kỳ Mùa Thu):</strong> Tương ứng tháng 9 &rarr; <code>Sep-YY</code> (Ví dụ: Fall2024 &rarr; <code>Sep-24</code>)</li>
          <li><strong className="text-ink-primary">Spring (Kỳ Mùa Xuân):</strong> Tương ứng tháng 1 &rarr; <code>Jan-YY</code> (Ví dụ: Spring2025 &rarr; <code>Jan-25</code>)</li>
          <li><strong className="text-ink-primary">Summer (Kỳ Mùa Hè):</strong> Tương ứng tháng 5 &rarr; <code>May-YY</code> (Ví dụ: Summer2026 &rarr; <code>May-26</code>)</li>
        </ul>
      </div>
    </ModalShell>
  );
};
