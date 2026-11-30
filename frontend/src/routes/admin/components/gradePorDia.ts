import { DIAS_SEMANA } from "../../../constants/diasSemana";
import { TURNOS } from "../../../constants/turnos";
import { formatarDataCurta, formatarDia } from "../../../utils/formatacao";
import type { CelulaGrade } from "./gradeEscala";

export interface CarrinhoDaSecao {
  carrinhoId: number;
  nome: string;
}

/**
 * Uma seção da tela da Escala: um dia da semana (carrinhos normais) ou uma data especial
 * (regra 10a). Turnos nas linhas, carrinhos nas colunas — a mesma ordem da imagem de
 * Compartilhar (dia → turno → carrinho).
 */
export interface SecaoDia {
  chave: string;
  /** "Segunda-feira" ou, na data especial, "Quarta-feira, 18/11". */
  rotulo: string;
  /** Texto do botão de dia no celular: "Seg" ou "18/11". */
  curto: string;
  dataEspecial: boolean;
  /** Na escala semanal, as mesmas colunas em todos os dias, para o carrinho não mudar de lugar. */
  carrinhos: CarrinhoDaSecao[];
  /** Turnos com vaga em algum carrinho da seção, na ordem fixa dos turnos. */
  turnoIds: number[];
  celulas: CelulaGrade[];
}

function colunas(celulas: CelulaGrade[]): CarrinhoDaSecao[] {
  const carrinhos = new Map<number, CarrinhoDaSecao>();
  for (const c of celulas) {
    if (!carrinhos.has(c.carrinhoId)) carrinhos.set(c.carrinhoId, { carrinhoId: c.carrinhoId, nome: c.carrinhoNome });
  }
  return [...carrinhos.values()].sort((a, b) => a.carrinhoId - b.carrinhoId);
}

function turnosDe(celulas: CelulaGrade[]): number[] {
  return TURNOS.filter((t) => celulas.some((c) => c.turnoId === t.id)).map((t) => t.id);
}

/**
 * Agrupa a grade de gestão por dia: as cinco seções de Segunda a Sexta (vazias quando o dia
 * não tem vaga) e uma por data especial, em ordem de data. Ao contrário de Compartilhar, não
 * descarta nada: vagas vazias são onde o admin adiciona e para onde move.
 */
export function gradePorDia(celulas: CelulaGrade[]): SecaoDia[] {
  const normais = celulas.filter((c) => !c.carrinhoDataEspecial);
  const carrinhosDaSemana = colunas(normais);

  const semana = DIAS_SEMANA.map((d): SecaoDia => {
    const doDia = normais.filter((c) => c.diaSemana === d.valor);
    return {
      chave: `dia-${d.valor}`,
      rotulo: d.label,
      curto: d.curto,
      dataEspecial: false,
      carrinhos: carrinhosDaSemana,
      turnoIds: turnosDe(doDia),
      celulas: doDia,
    };
  });

  const datas = [...new Set(celulas.map((c) => c.carrinhoDataEspecial).filter((d): d is string => !!d))].sort();
  const especiais = datas.map((data): SecaoDia => {
    const daData = celulas.filter((c) => c.carrinhoDataEspecial === data);
    return {
      chave: `data-${data}`,
      rotulo: `${formatarDia(daData[0].diaSemana)}, ${formatarDataCurta(data)}`,
      curto: formatarDataCurta(data),
      dataEspecial: true,
      carrinhos: colunas(daData),
      turnoIds: turnosDe(daData),
      celulas: daData,
    };
  });

  return [...semana, ...especiais];
}

/** A vaga do carrinho nesse turno da seção; undefined = não configurada. */
export function celulaDaSecao(secao: SecaoDia, carrinhoId: number, turnoId: number): CelulaGrade | undefined {
  return secao.celulas.find((c) => c.carrinhoId === carrinhoId && c.turnoId === turnoId);
}
