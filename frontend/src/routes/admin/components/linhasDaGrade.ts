import { DIAS_SEMANA } from "../../../constants/diasSemana";
import { TURNOS } from "../../../constants/turnos";
import { formatarDataCurta, formatarDia, formatarTurno } from "../../../utils/formatacao";
import type { CelulaGrade } from "./gradeEscala";

/**
 * Regras comuns à tela da Escala e à imagem de Compartilhar (ambas dia → turno → carrinho),
 * para as duas organizarem a escala do mesmo jeito.
 */

/** 1 = Segunda … 5 = Sexta (DiaSemana) para uma data yyyy-MM-dd. */
export function diaDaSemanaDaData(data: string): number {
  const [ano, mes, dia] = data.split("-").map(Number);
  return new Date(ano, mes - 1, dia).getDay();
}

/** "Quarta-feira, 14/10": o dia da semana vem da data, não das vagas. */
export function rotuloDataEspecial(data: string): string {
  return `${formatarDia(diaDaSemanaDaData(data))}, ${formatarDataCurta(data)}`;
}

/** Uma linha da grade: um turno e o dia da semana das vagas dela. */
export interface LinhaDaGrade {
  diaSemana: number;
  turnoId: number;
  /**
   * "08:00–10:00". Na data especial, pedido antigo de outro dia da semana (a data do carrinho
   * mudou depois — regra 10 mantém os pedidos) leva o dia na frente: "Seg 08:00–10:00".
   */
  rotulo: string;
}

const ordemTurno = (id: number) => TURNOS.findIndex((t) => t.id === id);

/**
 * As linhas de uma seção (um dia da semana ou uma data especial): uma por (dia, turno) com vaga,
 * ordenadas por dia e pela ordem fixa dos turnos — o dia da própria data primeiro.
 */
export function linhasDaGrade(celulas: CelulaGrade[], dataEspecial: string | null): LinhaDaGrade[] {
  const diaDaData = dataEspecial ? diaDaSemanaDaData(dataEspecial) : null;
  const linhas = new Map<string, LinhaDaGrade>();
  for (const c of celulas) {
    const chave = `${c.diaSemana}-${c.turnoId}`;
    if (linhas.has(chave)) continue;
    const outroDia = diaDaData !== null && c.diaSemana !== diaDaData;
    const curto = DIAS_SEMANA.find((d) => d.valor === c.diaSemana)?.curto ?? `Dia ${c.diaSemana}`;
    linhas.set(chave, {
      diaSemana: c.diaSemana,
      turnoId: c.turnoId,
      rotulo: outroDia ? `${curto} ${formatarTurno(c.turnoId)}` : formatarTurno(c.turnoId),
    });
  }
  const ordemDia = (dia: number) => (dia === diaDaData ? 0 : dia);
  return [...linhas.values()].sort(
    (a, b) => ordemDia(a.diaSemana) - ordemDia(b.diaSemana) || ordemTurno(a.turnoId) - ordemTurno(b.turnoId),
  );
}
