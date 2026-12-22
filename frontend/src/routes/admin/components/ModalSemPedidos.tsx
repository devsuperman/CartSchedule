import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatarMes } from "../../../utils/formatacao";
import type { Publicador } from "./publicadores";

/** Quem não tem nenhum pedido na escala do mês (só informação — o sistema não sugere nada). */
export function ModalSemPedidos({
  mes,
  aberto,
  publicadores,
  onFechar,
}: {
  mes: string;
  aberto: boolean;
  publicadores: Publicador[];
  onFechar: () => void;
}) {
  return (
    <Dialog open={aberto} onOpenChange={(abrir) => !abrir && onFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Publicadores sem pedidos</DialogTitle>
          <DialogDescription>
            {publicadores.length === 0
              ? `Todos têm pedidos em ${formatarMes(mes)}.`
              : `Não têm nenhum pedido em ${formatarMes(mes)}.`}
          </DialogDescription>
        </DialogHeader>
        {publicadores.length > 0 && (
          <ul className="max-h-[60vh] list-none overflow-y-auto p-0" aria-label="Publicadores sem pedidos">
            {publicadores.map((p) => (
              <li key={p.id} className="border-t border-border py-2 first:border-t-0">
                <span className="block font-medium">{p.nome}</span>
                <span className="block text-[0.9rem] text-muted-foreground">{p.usuario ?? "Sem usuário"}</span>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
