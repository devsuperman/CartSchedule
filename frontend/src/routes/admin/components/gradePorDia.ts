import { DIAS_SEMANA } from "../../../constants/diasSemana";
import { formatarDataCurta } from "../../../utils/formatacao";
import type { CelulaGrade } from "./gradeEscala";
import { linhasDaGrade, rotuloDataEspecial, type LinhaDaGrade } from "./linhasDaGrade";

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
  /** yyyy-MM-dd na seção de data especial; null nos dias da semana. */
  dataEspecial: string | null;
  /** Na escala semanal, as mesmas colunas em todos os dias, para o carrinho não mudar de lugar. */
  carrinhos: CarrinhoDaSecao[];
  linhas: LinhaDaGrade[];
  celulas: CelulaGrade[];
}

function colunas(celulas: CelulaGrade[]): CarrinhoDaSecao[] {
  const carrinhos = new Map<number, CarrinhoDaSecao>();
  for (const c of celulas) {
    if (!carrinhos.has(c.carrinhoId)) carrinhos.set(c.carrinhoId, { carrinhoId: c.carrinhoId, nome: c.carrinhoNome });
  }
  return [...carrinhos.values()].sort((a, b) => a.carrinhoId - b.carrinhoId);
}

/**
 * Agrupa a grade de gestão por dia: as cinco seções de Segunda a Sexta (vazias quando o dia
 * não tem vaga) e uma por data especial, em ordem de data. Ao contrário de Compartilhar, não
 * descarta nada: vagas vazias são onde o admin adiciona e para onde move. Tudo de um carrinho
 * de data especial fica na seção da data, inclusive pedidos antigos de outro dia ou mês (a data
 * mudou depois), numa linha com o dia (`linhasDaGrade`).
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
      dataEspecial: null,
      carrinhos: carrinhosDaSemana,
      linhas: linhasDaGrade(doDia, null),
      celulas: doDia,
    };
  });

  const datas = [...new Set(celulas.map((c) => c.carrinhoDataEspecial).filter((d): d is string => !!d))].sort();
  const especiais = datas.map((data): SecaoDia => {
    const daData = celulas.filter((c) => c.carrinhoDataEspecial === data);
    return {
      chave: `data-${data}`,
      rotulo: rotuloDataEspecial(data),
      curto: formatarDataCurta(data),
      dataEspecial: data,
      carrinhos: colunas(daData),
      linhas: linhasDaGrade(daData, data),
      celulas: daData,
    };
  });

  return [...semana, ...especiais];
}

/** A vaga do carrinho nessa linha da seção; undefined = não configurada. */
export function celulaDaSecao(secao: SecaoDia, carrinhoId: number, linha: LinhaDaGrade): CelulaGrade | undefined {
  return secao.celulas.find(
    (c) => c.carrinhoId === carrinhoId && c.diaSemana === linha.diaSemana && c.turnoId === linha.turnoId,
  );
}
