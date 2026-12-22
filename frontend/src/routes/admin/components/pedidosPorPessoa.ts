import type { CelulaGrade, PedidoGrade } from "./gradeEscala";
import { celulaDaSecao, type SecaoDia } from "./gradePorDia";
import type { LinhaDaGrade } from "./linhasDaGrade";
import type { Publicador } from "./publicadores";

/** Um pedido da pessoa filtrada, com a seção e a linha da Escala em que ele está. */
export interface VagaDaPessoa {
  secao: SecaoDia;
  linha: LinhaDaGrade;
  celula: CelulaGrade;
  pedido: PedidoGrade;
}

/** As vagas da pessoa na mesma ordem da tela: dia → turno → carrinho, datas especiais no fim. */
export function vagasDaPessoa(secoes: SecaoDia[], publicadorId: string): VagaDaPessoa[] {
  return secoes.flatMap((secao) =>
    secao.linhas.flatMap((linha) =>
      secao.carrinhos.flatMap((carrinho) => {
        const celula = celulaDaSecao(secao, carrinho.carrinhoId, linha);
        const pedido = celula?.publicadores.find((p) => p.publicadorId === publicadorId);
        return celula && pedido ? [{ secao, linha, celula, pedido }] : [];
      }),
    ),
  );
}

/** Quantos pedidos cada publicador tem na escala; quem não tem nenhum fica fora do mapa. */
export function totalPorPublicador(celulas: CelulaGrade[]): Map<string, number> {
  const total = new Map<string, number>();
  for (const { publicadorId } of celulas.flatMap((c) => c.publicadores)) {
    total.set(publicadorId, (total.get(publicadorId) ?? 0) + 1);
  }
  return total;
}

/**
 * Publicadores sem nenhum pedido na escala. Pedido adicionado pelo admin também conta; pedido
 * excluído não deixa registro, então quem só tinha esse volta a aparecer aqui.
 */
export function publicadoresSemPedido(publicadores: Publicador[], total: Map<string, number>): Publicador[] {
  return publicadores.filter((p) => !total.has(p.id));
}

export function formatarPedidos(n: number): string {
  return n === 0 ? "Sem pedidos" : `${n} ${n === 1 ? "pedido" : "pedidos"}`;
}
