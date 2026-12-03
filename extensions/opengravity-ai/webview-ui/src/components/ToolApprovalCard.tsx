import React from "react";
import type { PendingToolApproval } from "../../../src/shared/protocol";

interface ToolApprovalCardProps {
  approval: PendingToolApproval;
  onDecision: (requestId: string, approved: boolean) => void;
}

export const ToolApprovalCard: React.FC<ToolApprovalCardProps> = ({ approval, onDecision }) => {
  return (
    <div className="og-approval">
      <div className="og-approval-title">Approval Required: {approval.summary}</div>

      {approval.command && <div className="og-approval-cmd">$ {approval.command}</div>}

      {approval.diffPreview && (
        <div className="og-code-block">
          <div className="og-code-header">
            <span>{approval.diffPreview.filePath}</span>
            <span>Proposed change</span>
          </div>
          <pre className="og-code-pre">{approval.diffPreview.after.slice(0, 1200)}</pre>
        </div>
      )}

      <div className="og-approval-actions">
        <button
          type="button"
          className="og-btn-secondary"
          onClick={() => onDecision(approval.requestId, false)}
        >
          Reject
        </button>
        <button
          type="button"
          className="og-btn-primary"
          onClick={() => onDecision(approval.requestId, true)}
        >
          Approve
        </button>
      </div>
    </div>
  );
};
