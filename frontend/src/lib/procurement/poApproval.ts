import { supabase } from './supabaseClient';

export interface ApprovalResult {
  success: boolean;
  error?: string;
}

export async function approvePO(poId: string): Promise<ApprovalResult> {
  const { data, error } = await supabase.rpc('approve_po', { p_po_id: poId });
  if (error) throw error;
  return data as ApprovalResult;
}

export async function rejectPO(poId: string, reason: string): Promise<ApprovalResult> {
  const { data, error } = await supabase.rpc('reject_po', { p_po_id: poId, p_reason: reason });
  if (error) throw error;
  return data as ApprovalResult;
}
