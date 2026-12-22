import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatarDataCurta } from "../../../utils/formatacao";
import { classeEstado, estadoVaga, ROTULO_ESTADO } from "./gradeEscala";
import type { VagaDaPessoa } from "./pedidosPorPessoa";

const ORIGEM_ADMINISTRADOR = 2;

/**
 * A escala filtrada por uma pessoa: só as vagas dela, com quem mais está em cada uma. Tocar
 * numa vaga seleciona o pedido, como tocar no nome na grade. A cor é a do estado da vaga (regra 1).
 */
export function VagasDaPessoa({
  nome,
  vagas,
  selecionadoId,
  onTocarPedido,
}: {
  nome: string;
  vagas: VagaDaPessoa[];
  selecionadoId: number | null;
  onTocarPedido: (solicitacaoId: number) => void;
}) {
  if (vagas.length === 0) {
    return (
      <Card className="items-center py-8 text-center text-muted-foreground">{nome} não tem pedidos nesta escala.</Card>
    );
  }

  return (
    <ul className="flex list-none flex-col gap-2 p-0" aria-label={`Vagas de ${nome}`}>
      {vagas.map(({ secao, linha, celula, pedido }) => {
        const outros = celula.publicadores.filter((p) => p.solicitacaoId !== pedido.solicitacaoId);
        const selecionado = pedido.solicitacaoId === selecionadoId;
        return (
          <li key={pedido.solicitacaoId}>
            <button
              type="button"
              aria-pressed={selecionado}
              onClick={() => onTocarPedido(pedido.solicitacaoId)}
              className={cn(
                "flex min-h-11 w-full cursor-pointer flex-col items-start gap-0.5 rounded-lg border border-border bg-card p-3 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-primary/50",
                classeEstado(estadoVaga(celula)),
                selecionado && "border-primary ring-2 ring-primary",
              )}
            >
              <strong className="tabular-nums">
                {secao.rotulo} · {linha.rotulo}
              </strong>
              <span>{celula.carrinhoNome}</span>
              {secao.dataEspecial && (
                <span className="text-sm font-semibold text-muted-foreground">
                  Somente em {formatarDataCurta(secao.dataEspecial)}
                </span>
              )}
              <span className="text-sm text-muted-foreground">
                {outros.length > 0
                  ? `Com: ${outros.map((p) => p.publicadorNome).join(", ")}`
                  : "Ninguém mais nesta vaga"}
              </span>
              {pedido.origem === ORIGEM_ADMINISTRADOR && (
                <span className="text-sm text-muted-foreground">Adicionado pelo administrador</span>
              )}
              <span className="sr-only">{ROTULO_ESTADO[estadoVaga(celula)]}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
