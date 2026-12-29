import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  FormHelperText,
  FormLabel,
  Radio,
  RadioGroup,
  Typography,
} from '@mui/material';
import { Button, Input } from './index';
import { tokens } from '../../app/theme';
import type { DiscardReason, ItemUnit } from '../../domain/contracts';
import { CloseDraft, DISCARD_REASONS, validateClose } from '../../features/inventory/closeItem';
import { unitLabel } from '../../features/inventory/openItem';

export interface ItemActionConfirm {
  action: 'finished' | 'discarded';
  discardedAmount?: number;
  reason?: DiscardReason;
  /** Set when the user confirmed the preselected "finished" without choosing it; never valid for an expired item. */
  defaulted?: true;
}

export interface ItemActionModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (input: ItemActionConfirm) => void;
  itemName: string;
  itemAmount: number;
  itemType: ItemUnit;
  loading?: boolean;
  /** Error from the last attempt; the dialog stays open so the same intent can be retried. */
  error?: string | null;
  /** The batch was closed by another action: nothing more can be done here. */
  closedElsewhere?: boolean;
  /** How long ago the item expired, e.g. "לפני 5 שעות". When set, no action is preselected. */
  expiredSince?: string;
}

/** Only what the user chose. Defaults are derived below, so they follow the item if it expires while the dialog is open. */
type ChosenDraft = Omit<CloseDraft, 'action'> & { action: CloseDraft['action'] | '' };
const emptyDraft: ChosenDraft = { action: '', amountRaw: '', reason: '' };

export const ItemActionModal: React.FC<ItemActionModalProps> = ({
  open,
  onClose,
  onConfirm,
  itemName,
  itemAmount,
  itemType,
  loading = false,
  error,
  closedElsewhere = false,
  expiredSince,
}) => {
  const [chosen, setDraft] = useState<ChosenDraft>(emptyDraft);
  const expired = expiredSince !== undefined;
  const action = chosen.action || (expired ? '' : 'finished');
  const reason = chosen.reason || (expired && action === 'discarded' ? 'expired' : '');
  const [fieldError, setFieldError] = useState<{ field: 'amount' | 'reason'; message: string } | null>(null);

  useEffect(() => {
    if (open) {
      setDraft({ ...emptyDraft, amountRaw: String(itemAmount) });
      setFieldError(null);
    }
  }, [open, itemAmount]);

  const update = (patch: Partial<ChosenDraft>) => {
    setDraft(prev => ({ ...prev, ...patch }));
    setFieldError(null);
  };

  const handleConfirm = () => {
    if (loading || closedElsewhere || !action) return;
    const result = validateClose({ action, amountRaw: chosen.amountRaw, reason }, itemType, itemAmount);
    if (!result.ok) {
      setFieldError({ field: result.field, message: result.message });
      return;
    }
    onConfirm({ action, discardedAmount: result.discardedAmount, reason: result.reason, ...(chosen.action ? {} : { defaulted: true }) });
  };

  const handleClose = () => {
    if (!loading) onClose();
  };

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="xs" fullWidth dir="rtl" aria-labelledby="item-action-title"
      sx={{ '& .MuiDialog-paper': { m: 1.5, width: 'calc(100% - 24px)', maxHeight: 'calc(100% - 24px)' } }}>
      <DialogTitle id="item-action-title" sx={{ paddingBottom: tokens.spacing.sm }}>
        <Typography component="span" sx={{ color: tokens.colors.text.primary, display: 'block', fontSize: '1.15rem', fontWeight: 700 }}>
          עדכון מצב פריט
        </Typography>
        <Typography component="span" variant="body2" sx={{ color: tokens.colors.text.muted, marginTop: tokens.spacing.sm, display: 'block' }}>
          {itemName} ({itemAmount} {unitLabel(itemType)})
        </Typography>
        {expired && (
          <Typography component="span" variant="body2" sx={{ color: tokens.colors.danger, fontWeight: 700, display: 'block' }}>
            פג תוקף {expiredSince}
          </Typography>
        )}
      </DialogTitle>

      <DialogContent sx={{ paddingY: tokens.spacing.lg }}>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: tokens.spacing.lg }}>
          {closedElsewhere ? (
            <Alert severity="warning">הפריט כבר סומן כנגמר או כנזרק על ידי פעולה אחרת. הרשימה מתעדכנת.</Alert>
          ) : (
            <>
              <RadioGroup
                value={action}
                onChange={e => update({ action: e.target.value as CloseDraft['action'] })}
                aria-label={expired ? 'מה קרה לפריט? יש לבחור פעולה' : 'פעולה'}
              >
                <FormControlLabel
                  value="finished"
                  control={<Radio />}
                  disabled={loading}
                  sx={{
                    m: 0,
                    mb: 1,
                    minHeight: 56,
                    px: 1,
                    border: 1,
                    borderColor: action === 'finished' ? 'primary.main' : 'divider',
                    borderRadius: 1,
                    bgcolor: action === 'finished' ? tokens.colors.primaryTint : 'transparent',
                  }}
                  label={
                    <Box>
                      <Typography variant="body1" sx={{ fontWeight: 600 }}>נגמר</Typography>
                      <Typography variant="body2" sx={{ color: tokens.colors.text.muted }}>
                        השתמשנו בכל הכמות
                      </Typography>
                    </Box>
                  }
                />
                <FormControlLabel
                  value="discarded"
                  control={<Radio />}
                  disabled={loading}
                  sx={{
                    m: 0,
                    mb: 1,
                    minHeight: 56,
                    px: 1,
                    border: 1,
                    borderColor: action === 'discarded' ? 'primary.main' : 'divider',
                    borderRadius: 1,
                    bgcolor: action === 'discarded' ? tokens.colors.primaryTint : 'transparent',
                  }}
                  label={
                    <Box>
                      <Typography variant="body1" sx={{ fontWeight: 600 }}>נזרק</Typography>
                      <Typography variant="body2" sx={{ color: tokens.colors.text.muted }}>
                        זרקנו חלק מהכמות או את כולה
                      </Typography>
                    </Box>
                  }
                />
              </RadioGroup>

              {action === 'discarded' && (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: tokens.spacing.md }}>
                  <Input
                    label={`כמות שנזרקה (${unitLabel(itemType)})`}
                    value={chosen.amountRaw}
                    onChange={e => update({ amountRaw: e.target.value })}
                    disabled={loading}
                    error={fieldError?.field === 'amount'}
                    helperText={fieldError?.field === 'amount' ? fieldError.message : `עד ${itemAmount} ${unitLabel(itemType)}`}
                    inputProps={{ inputMode: itemType === 'kg' ? 'decimal' : 'numeric', dir: 'ltr', 'aria-label': 'כמות שנזרקה', enterKeyHint: 'done' }}
                  />
                  <FormControl error={fieldError?.field === 'reason'} disabled={loading}>
                    <FormLabel id="discard-reason-label" sx={{ fontWeight: 700 }}>סיבת זריקה</FormLabel>
                    <RadioGroup
                      row
                      aria-labelledby="discard-reason-label"
                      value={reason}
                      onChange={e => update({ reason: e.target.value as DiscardReason })}
                    >
                      {DISCARD_REASONS.map(r => (
                        <FormControlLabel key={r.value} value={r.value} control={<Radio />} label={r.label} sx={{ minHeight: 44, m: 0, marginInlineEnd: 1 }} />
                      ))}
                    </RadioGroup>
                    {fieldError?.field === 'reason' && <FormHelperText>{fieldError.message}</FormHelperText>}
                  </FormControl>
                </Box>
              )}

              {action === 'discarded' && (
                <Typography variant="body2" color="text.secondary">
                  הפריט ייסגר במלואו. רק הכמות שנזרקה תירשם כפחת.
                </Typography>
              )}
            </>
          )}

          {error && !closedElsewhere && (
            <Alert severity="error" role="alert">
              {error}
            </Alert>
          )}
        </Box>
      </DialogContent>

      <DialogActions sx={{ padding: tokens.spacing.lg, gap: tokens.spacing.md }}>
        <Button onClick={handleClose} variant="outlined" disabled={loading} sx={{ minHeight: 44 }}>
          {closedElsewhere ? 'סגור' : 'ביטול'}
        </Button>
        {!closedElsewhere && (
          // Not using the shared Button's `loading` (it replaces the label with a generic "טוען...").
          <Button onClick={handleConfirm} variant="contained" disabled={loading || !action} sx={{ minHeight: 44, flex: 1 }}>
            {loading ? 'שולח...' : !action ? 'בחר נגמר או נזרק' : action === 'finished' ? 'סמן כנגמר' : 'סמן כנזרק'}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};
