import { useMutation, useQueryClient } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useClient } from "@/lib/api";
import { factoryKeys } from "@/lib/factory";
import { useTranslation } from "@/lib/i18n";

/**
 * **Reset budget** (§10.1), with a confirmation: today's spend so far stops counting toward
 * today's daily budget, and a loop paused for the budget runs again. Usage and the digest still
 * report the whole day. A button on the daily-budget pause banner and the Factory view's header,
 * or (`link`) a small "Reset" by the Spend today meter.
 */
export function ResetBudgetButton({
  projectId,
  link = false,
  size = "xs",
}: {
  projectId: string;
  /** A small text link (by the meter) instead of a button. */
  link?: boolean;
  size?: "xs" | "sm";
}) {
  const { t } = useTranslation();
  const client = useClient();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const reset = useMutation({
    mutationFn: () => client.factory.resetBudget(projectId),
    onSuccess: (status) => {
      queryClient.setQueryData(factoryKeys.status(projectId), status);
      void queryClient.invalidateQueries({ queryKey: factoryKeys.all });
      toast.success(t("extra.budgetReset.done"), {
        description: t("extra.budgetReset.doneHelp"),
      });
    },
    onError: (e) => toast.error(t("extra.budgetReset.failed"), { description: e.message }),
  });

  return (
    <>
      {link ? (
        <button
          type="button"
          className="text-3xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-50"
          onClick={() => setOpen(true)}
          disabled={reset.isPending}
          title={t("extra.budgetReset.linkTitle")}
          data-testid="factory-budget-reset"
        >
          {t("extra.budgetReset.reset")}
        </button>
      ) : (
        <Button
          size={size}
          variant="outline"
          onClick={() => setOpen(true)}
          disabled={reset.isPending}
          data-testid="factory-budget-reset"
        >
          <RotateCcw /> {t("extra.budgetReset.button")}
        </Button>
      )}
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("extra.budgetReset.confirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("extra.budgetReset.confirmBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => reset.mutate()}>
              {t("extra.budgetReset.button")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
