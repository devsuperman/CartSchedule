import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch, ApiError } from "../../api/client";
import EscalaFinal from "./EscalaFinal";
import RedirecionaParaEscala from "./RedirecionaParaEscala";
import type { Publicador } from "./components/publicadores";

vi.mock("../../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/client")>()),
  apiFetch: vi.fn(),
}));

const mockApiFetch = vi.mocked(apiFetch);

function pedido(solicitacaoId: number, publicadorId: string, publicadorNome: string, totalNaEscala: number) {
  return { solicitacaoId, publicadorId, publicadorNome, origem: 1, totalNaEscala, criancaOuIdoso: false };
}

function celula(carrinhoId: number, diaSemana: number, turnoId: number, publicadores: unknown[], disponivel = true) {
  return {
    carrinhoId,
    carrinhoNome: `Carrinho 0${carrinhoId}`,
    diaSemana,
    turnoId,
    disponivel,
    publicadores,
  };
}

// Turnos: 1 = 06–08, 2 = 08–10, 3 = 10–12. Ana tem 2 pedidos na escala.
// Estados: C1 Seg 08–10 com excesso (3, ninguém marcado); C1 Seg 10–12 vazia; C1 Ter 08–10
// completa; C2 Seg 06–08 com 1 pessoa; C2 Seg 08–10 com 1 pessoa (não configurada).
const GRADE = {
  mes: "2026-10",
  celulas: [
    celula(1, 1, 2, [pedido(1, "ana", "Ana", 2), pedido(2, "bia", "Bia", 1), pedido(3, "caio", "Caio", 1)]),
    celula(1, 1, 3, []),
    celula(1, 2, 2, [pedido(4, "ana", "Ana", 2), pedido(5, "fabi", "Fabi", 1)]),
    celula(2, 1, 1, [pedido(6, "dani", "Dani", 1)]),
    celula(2, 1, 2, [pedido(7, "edu", "Edu", 1)], false),
  ],
};

function publicador(id: string, nome: string, usuario: string | null, criancaOuIdoso = false): Publicador {
  return { id, nome, usuario, criancaOuIdoso, administrador: false, temPin: usuario !== null, ehVoce: false };
}

// Contas (GET /api/admin/publicadores); Bia já está em C1 Seg 08–10.
const PUBLICADORES = [
  publicador("bia", "Bia", "bia"),
  publicador("gil", "Gil Souza", "gilzinho"),
  publicador("jose", "José Lima", "ze"),
  publicador("lia", "Vó Lia", null, true),
];

/** Resposta de POST /api/admin/escalas/{mes}/solicitacoes para o publicador do corpo. */
function solicitacaoCriada(body: string, pessoas: Pick<Publicador, "id" | "nome" | "criancaOuIdoso">[]) {
  const { publicadorId, carrinhoId, diaSemana, turnoId } = JSON.parse(body);
  const p = pessoas.find((x) => x.id === publicadorId)!;
  return { id: 99, publicadorId, publicadorNome: p.nome, carrinhoId, diaSemana, turnoId, origem: 2, criancaOuIdoso: p.criancaOuIdoso };
}

beforeEach(() => {
  mockApiFetch.mockReset();
  mockApiFetch.mockImplementation(async (path, init) => {
    if (path === "/api/admin/escalas/2026-10/grade") return structuredClone(GRADE);
    if (path === "/api/admin/publicadores" && !init?.method) return structuredClone(PUBLICADORES);
    if (init?.method === "PATCH" || init?.method === "DELETE" || init?.method === "PUT") return undefined;
    if (path === "/api/admin/escalas/2026-10/solicitacoes" && init?.method === "POST") {
      return solicitacaoCriada(init.body as string, PUBLICADORES);
    }
    throw new Error(`chamada inesperada: ${path}`);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function renderTela() {
  render(
    <MemoryRouter initialEntries={["/admin/escalas/2026-10"]}>
      <Routes>
        <Route path="/admin/escalas/:mes" element={<EscalaFinal />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByRole("heading", { name: "Escala" });
  return userEvent.setup();
}

/** Botão de dia no celular (um por dia da semana e um por data especial). */
function dia(nome: string | RegExp) {
  return within(screen.getByRole("group", { name: "Dia da escala" })).getByRole("button", { name: nome });
}

/** Vaga no celular: a linha do carrinho dentro do bloco do turno, no dia escolhido. */
function vaga(nomeCarrinho: string, turno: string) {
  return within(screen.getByRole("region", { name: turno })).getByText(nomeCarrinho).closest("li") as HTMLElement;
}

function barraDeAcoes() {
  return screen.getByRole("region", { name: "Ações do pedido selecionado" });
}

function chamadas(metodo: string) {
  return mockApiFetch.mock.calls.filter(([, init]) => init?.method === metodo);
}

describe("EscalaFinal (gestão da escala)", () => {
  it("mostra todas as vagas, inclusive as vazias, coloridas pelo estado e sem texto de ocupação", async () => {
    const user = await renderTela();

    expect(screen.getByText("Pedidos").nextSibling).toHaveTextContent("7");
    expect(screen.getByText("Vagas com 1 pessoa").nextSibling).toHaveTextContent("2");
    expect(screen.getByText("Vagas com excesso").nextSibling).toHaveTextContent("1");

    const vazia = vaga("Carrinho 01", "10:00–12:00");
    const excesso = vaga("Carrinho 01", "08:00–10:00");
    const umaPessoa = vaga("Carrinho 02", "06:00–08:00");
    expect(within(vazia).getByText("vaga vazia")).toHaveClass("sr-only");
    expect(vazia).not.toHaveClass("bg-destructive-muted");
    expect(vazia).not.toHaveClass("bg-success-muted");
    expect(within(excesso).getByText("vaga com excesso")).toHaveClass("sr-only");
    expect(excesso).toHaveClass("bg-destructive-muted");
    expect(within(umaPessoa).getByText("vaga com 1 pessoa")).toHaveClass("sr-only");
    expect(umaPessoa).toHaveClass("bg-destructive-muted");
    for (const texto of ["livre", "cheia", /de 2$/, /pessoas$/]) {
      expect(screen.queryByText(texto)).not.toBeInTheDocument();
    }

    // Abre no primeiro dia com vagas; ponto vermelho somando todos os carrinhos do dia.
    expect(dia("Segunda-feira, 3 vagas precisam de atenção")).toHaveAttribute("aria-pressed", "true");
    // Um bloco por turno do dia, com uma linha por carrinho que tem a vaga.
    const turno08 = screen.getByRole("region", { name: "08:00–10:00" });
    expect(within(turno08).getAllByRole("listitem").map((li) => li.firstChild?.textContent)).toEqual([
      "Carrinho 01",
      "Carrinho 02",
    ]);
    expect(within(screen.getByRole("region", { name: "06:00–08:00" })).queryByText("Carrinho 01")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Carrinho 01" })).not.toBeInTheDocument();
    await user.click(dia("Terça-feira"));
    const completa = vaga("Carrinho 01", "08:00–10:00");
    expect(within(completa).getByText("vaga completa")).toHaveClass("sr-only");
    expect(completa).toHaveClass("bg-success-muted");
    // Quinta não tem vaga no Carrinho 01.
    expect(dia("Quinta-feira")).toBeDisabled();
  });

  it("tocar num nome abre a barra com Mover em destaque, sem Cancelar; Fechar só tira a seleção", async () => {
    const user = await renderTela();

    await user.click(within(vaga("Carrinho 01", "08:00–10:00")).getByRole("button", { name: "Ana" }));

    const barra = barraDeAcoes();
    expect(within(barra).getByText("Carrinho 01, Segunda-feira, 08:00–10:00 · 2 pedidos nesta escala")).toBeInTheDocument();
    expect(within(barra).getByRole("button", { name: "Mover" })).toBeInTheDocument();
    expect(within(barra).getByRole("button", { name: "Editar pessoa" })).toBeInTheDocument();
    expect(within(barra).getByRole("button", { name: "Excluir pedido" })).toBeInTheDocument();
    expect(within(barra).queryByRole("button", { name: /cancelar/i })).not.toBeInTheDocument();
    // Editar nome e Excluir à esquerda, Mover à direita.
    expect(within(barra).getAllByRole("button").map((b) => b.textContent || b.getAttribute("aria-label"))).toEqual([
      "Fechar",
      "Editar pessoa",
      "Excluir pedido",
      "Mover",
    ]);

    await user.click(within(barra).getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("region", { name: "Ações do pedido selecionado" })).not.toBeInTheDocument();

    // Tocar de novo no mesmo nome também tira a seleção.
    const ana = within(vaga("Carrinho 01", "08:00–10:00")).getByRole("button", { name: "Ana" });
    await user.click(ana);
    await user.click(ana);
    expect(screen.queryByRole("region", { name: "Ações do pedido selecionado" })).not.toBeInTheDocument();
    expect(chamadas("PATCH")).toHaveLength(0);
    expect(chamadas("DELETE")).toHaveLength(0);
  });

  it("move para uma vaga vazia: toca em Mover, na vaga e confirma", async () => {
    const user = await renderTela();

    await user.click(within(vaga("Carrinho 01", "08:00–10:00")).getByRole("button", { name: "Caio" }));
    await user.click(within(barraDeAcoes()).getByRole("button", { name: "Mover" }));
    expect(within(barraDeAcoes()).getByText("Toque na vaga para onde Caio vai.")).toBeInTheDocument();

    const destino = screen.getByRole("button", { name: "Mover para Carrinho 01, Segunda-feira, 10:00–12:00 (fica com 1 pessoa)" });
    expect(destino).toHaveClass("bg-destructive-muted");
    await user.click(destino);
    const modal = screen.getByRole("dialog", { name: "Mover Caio?" });
    expect(modal).toHaveTextContent(
      "De Carrinho 01, Segunda-feira, 08:00–10:00 para Carrinho 01, Segunda-feira, 10:00–12:00.",
    );
    expect(within(modal).queryByRole("alert")).not.toBeInTheDocument();
    await user.click(within(modal).getByRole("button", { name: "Mover" }));

    expect(mockApiFetch).toHaveBeenCalledWith("/api/admin/solicitacoes/3", {
      method: "PATCH",
      body: JSON.stringify({ carrinhoId: 1, diaSemana: 1, turnoId: 3 }),
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(within(vaga("Carrinho 01", "10:00–12:00")).getByRole("button", { name: "Caio" })).toBeInTheDocument();
    expect(within(vaga("Carrinho 01", "08:00–10:00")).queryByRole("button", { name: "Caio" })).not.toBeInTheDocument();
    expect(within(vaga("Carrinho 01", "08:00–10:00")).getByText("vaga completa")).toBeInTheDocument();
    expect(vaga("Carrinho 01", "08:00–10:00")).toHaveClass("bg-success-muted");
    expect(screen.getByRole("status")).toHaveTextContent("Caio agora está em Carrinho 01, Segunda-feira, 10:00–12:00.");
    expect(screen.queryByRole("region", { name: "Ações do pedido selecionado" })).not.toBeInTheDocument();
  });

  it("move para outro dia numa vaga completa: avisa do excesso, mas deixa mover", async () => {
    const user = await renderTela();

    await user.click(within(vaga("Carrinho 01", "08:00–10:00")).getByRole("button", { name: "Bia" }));
    await user.click(within(barraDeAcoes()).getByRole("button", { name: "Mover" }));
    // A seleção continua ao trocar de dia.
    await user.click(dia("Terça-feira"));
    await user.click(screen.getByRole("button", { name: "Mover para Carrinho 01, Terça-feira, 08:00–10:00 (fica com excesso)" }));

    const modal = screen.getByRole("dialog", { name: "Mover Bia?" });
    expect(modal).toHaveTextContent("Essa vaga já tem 2 pessoas. Com Bia, ficará com excesso.");
    await user.click(within(modal).getByRole("button", { name: "Mover" }));

    expect(chamadas("PATCH")).toHaveLength(1);
    expect(within(vaga("Carrinho 01", "08:00–10:00")).getByText("vaga com excesso")).toBeInTheDocument();
  });

  it("avisa quando a vaga de origem fica com uma pessoa só", async () => {
    const user = await renderTela();

    await user.click(dia("Terça-feira"));
    await user.click(within(vaga("Carrinho 01", "08:00–10:00")).getByRole("button", { name: "Fabi" }));
    await user.click(within(barraDeAcoes()).getByRole("button", { name: "Mover" }));
    await user.click(dia(/^Segunda-feira/));
    await user.click(screen.getByRole("button", { name: /^Mover para Carrinho 01, Segunda-feira, 10:00–12:00/ }));

    expect(screen.getByRole("dialog", { name: "Mover Fabi?" })).toHaveTextContent(
      "Carrinho 01, Terça-feira, 08:00–10:00 ficará só com Ana.",
    );
  });

  it("vaga não configurada não vira destino e a de origem fica marcada", async () => {
    const user = await renderTela();

    await user.click(within(vaga("Carrinho 02", "06:00–08:00")).getByRole("button", { name: "Dani" }));
    await user.click(within(barraDeAcoes()).getByRole("button", { name: "Mover" }));

    expect(screen.queryByRole("button", { name: /^Mover para Carrinho 02, Segunda-feira, 08:00–10:00/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Mover para Carrinho 02, Segunda-feira, 06:00–08:00/ })).not.toBeInTheDocument();
    expect(within(vaga("Carrinho 02", "06:00–08:00")).getByText("sai daqui")).toBeInTheDocument();
  });

  it("duplicidade (409) aparece no modal e nada muda", async () => {
    mockApiFetch.mockImplementation(async (path, init) => {
      if (path === "/api/admin/escalas/2026-10/grade") return structuredClone(GRADE);
      if (init?.method === "PATCH") throw new ApiError(409, "Solicitação duplicada.");
      throw new Error(`chamada inesperada: ${path}`);
    });
    const user = await renderTela();

    await user.click(within(vaga("Carrinho 01", "08:00–10:00")).getByRole("button", { name: "Ana" }));
    await user.click(within(barraDeAcoes()).getByRole("button", { name: "Mover" }));
    await user.click(screen.getByRole("button", { name: "Mover para Carrinho 01, Segunda-feira, 10:00–12:00 (fica com 1 pessoa)" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Mover" }));

    expect(within(screen.getByRole("dialog")).getByText("Ana já tem um pedido nessa vaga.")).toBeInTheDocument();
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Voltar" }));
    // Continua escolhendo o destino, com a Ana ainda na vaga de origem.
    const origem = vaga("Carrinho 01", "08:00–10:00");
    expect(within(origem).getByText("Ana")).toBeInTheDocument();
    expect(within(origem).getByText("sai daqui")).toBeInTheDocument();
  });

  it("Excluir pede confirmação, apaga e atualiza a contagem de apoio da pessoa", async () => {
    const user = await renderTela();

    await user.click(within(vaga("Carrinho 01", "08:00–10:00")).getByRole("button", { name: "Ana" }));
    await user.click(within(barraDeAcoes()).getByRole("button", { name: "Excluir pedido" }));
    const modal = screen.getByRole("dialog", { name: "Excluir pedido?" });
    expect(modal).toHaveTextContent("Ana — Carrinho 01, Segunda-feira, 08:00–10:00. Isso não pode ser desfeito.");
    await user.click(within(modal).getByRole("button", { name: "Excluir" }));

    expect(mockApiFetch).toHaveBeenCalledWith("/api/admin/solicitacoes/1", { method: "DELETE" });
    expect(within(vaga("Carrinho 01", "08:00–10:00")).queryByRole("button", { name: "Ana" })).not.toBeInTheDocument();

    await user.click(dia("Terça-feira"));
    await user.click(within(vaga("Carrinho 01", "08:00–10:00")).getByRole("button", { name: "Ana" }));
    expect(within(barraDeAcoes()).getByText(/· 1 pedido nesta escala$/)).toBeInTheDocument();
  });

  it("Voltar no modal de exclusão não apaga nada", async () => {
    const user = await renderTela();

    await user.click(within(vaga("Carrinho 01", "08:00–10:00")).getByRole("button", { name: "Bia" }));
    await user.click(within(barraDeAcoes()).getByRole("button", { name: "Excluir pedido" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Voltar" }));

    expect(chamadas("DELETE")).toHaveLength(0);
    expect(within(vaga("Carrinho 01", "08:00–10:00")).getByRole("button", { name: "Bia" })).toBeInTheDocument();
  });

  it("adiciona um publicador existente, buscando pelo nome, tocando no + de uma vaga", async () => {
    const user = await renderTela();

    await user.click(screen.getByRole("button", { name: "Adicionar pessoa em Carrinho 01, Segunda-feira, 10:00–12:00" }));
    const modal = screen.getByRole("dialog", { name: "Adicionar pessoa" });
    expect(mockApiFetch).toHaveBeenCalledWith("/api/admin/publicadores");
    expect(within(modal).getByRole("button", { name: "Adicionar" })).toBeDisabled();
    await user.type(within(modal).getByRole("searchbox", { name: "Buscar publicador" }), "gil");
    expect(within(modal).queryByRole("button", { name: /José Lima/ })).not.toBeInTheDocument();
    await user.click(await within(modal).findByRole("button", { name: /Gil Souza/ }));
    await user.click(within(modal).getByRole("button", { name: "Adicionar" }));

    expect(mockApiFetch).toHaveBeenCalledWith("/api/admin/escalas/2026-10/solicitacoes", {
      method: "POST",
      body: JSON.stringify({ publicadorId: "gil", carrinhoId: 1, diaSemana: 1, turnoId: 3 }),
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(within(vaga("Carrinho 01", "10:00–12:00")).getByRole("button", { name: "Gil Souza" })).toBeInTheDocument();
    expect(screen.getByText("Pedidos").nextSibling).toHaveTextContent("8");
    expect(screen.getByText("Vagas com 1 pessoa").nextSibling).toHaveTextContent("3");
  });

  it("a busca acha pelo usuário, sem maiúsculas nem acentos", async () => {
    const user = await renderTela();

    await user.click(screen.getByRole("button", { name: "Adicionar pessoa em Carrinho 01, Segunda-feira, 10:00–12:00" }));
    const modal = screen.getByRole("dialog", { name: "Adicionar pessoa" });
    const busca = within(modal).getByRole("searchbox", { name: "Buscar publicador" });

    await user.type(busca, "ZÉ");
    expect(await within(modal).findByRole("button", { name: /José Lima/ })).toBeEnabled();

    await user.clear(busca);
    await user.type(busca, "fabi");
    expect(modal).toHaveTextContent("Ninguém encontrado.");
    expect(within(modal).getByRole("link", { name: "Publicadores" })).toHaveAttribute("href", "/admin/publicadores");
    expect(within(modal).queryByRole("button", { name: "Novo publicador" })).not.toBeInTheDocument();
  });

  it("quem já está na vaga aparece desabilitado", async () => {
    const user = await renderTela();

    await user.click(within(vaga("Carrinho 01", "08:00–10:00")).getByRole("button", { name: /^Adicionar pessoa/ }));
    const modal = screen.getByRole("dialog", { name: "Adicionar pessoa" });

    expect(await within(modal).findByRole("button", { name: /Bia.*Já está nessa vaga/ })).toBeDisabled();
  });

  it("adicionar numa vaga completa avisa do excesso, a não ser que a pessoa seja criança ou idoso", async () => {
    const user = await renderTela();

    await user.click(dia("Terça-feira"));
    await user.click(screen.getByRole("button", { name: "Adicionar pessoa em Carrinho 01, Terça-feira, 08:00–10:00" }));
    const modal = screen.getByRole("dialog", { name: "Adicionar pessoa" });
    await user.click(await within(modal).findByRole("button", { name: /Gil Souza/ }));
    expect(modal).toHaveTextContent("Essa vaga já tem 2 pessoas. Com Gil Souza, ficará com excesso.");

    await user.click(within(modal).getByRole("button", { name: /Vó Lia/ }));
    expect(modal).not.toHaveTextContent("ficará com excesso");
    await user.click(within(modal).getByRole("button", { name: "Adicionar" }));

    const completa = vaga("Carrinho 01", "08:00–10:00");
    expect(within(completa).getByRole("button", { name: "Vó Lia (criança ou idoso)" })).toBeInTheDocument();
    expect(within(completa).getByText("vaga completa")).toBeInTheDocument();
    expect(completa).toHaveClass("bg-success-muted");
  });

  it("duplicidade (409) ao adicionar aparece no modal", async () => {
    mockApiFetch.mockImplementation(async (path) => {
      if (path === "/api/admin/escalas/2026-10/grade") return structuredClone(GRADE);
      if (path === "/api/admin/publicadores") return structuredClone(PUBLICADORES);
      throw new ApiError(409, "Solicitação duplicada.");
    });
    const user = await renderTela();

    await user.click(screen.getByRole("button", { name: "Adicionar pessoa em Carrinho 01, Segunda-feira, 10:00–12:00" }));
    const modal = screen.getByRole("dialog", { name: "Adicionar pessoa" });
    await user.click(await within(modal).findByRole("button", { name: /Gil Souza/ }));
    await user.click(within(modal).getByRole("button", { name: "Adicionar" }));

    expect(await within(modal).findByText("Essa pessoa já está nessa vaga.")).toBeInTheDocument();
  });

  it("vaga não configurada não tem o + de adicionar", async () => {
    await renderTela();

    expect(
      screen.queryByRole("button", { name: "Adicionar pessoa em Carrinho 02, Segunda-feira, 08:00–10:00" }),
    ).not.toBeInTheDocument();
  });

  it("Editar pessoa renomeia todos os pedidos da pessoa", async () => {
    const user = await renderTela();

    await user.click(within(vaga("Carrinho 01", "08:00–10:00")).getByRole("button", { name: "Ana" }));
    await user.click(within(barraDeAcoes()).getByRole("button", { name: "Editar pessoa" }));
    const campo = screen.getByRole("textbox", { name: "Nome do publicador" });
    await user.clear(campo);
    await user.type(campo, "Ana Paula");
    await user.click(screen.getByRole("button", { name: "Salvar" }));

    expect(within(vaga("Carrinho 01", "08:00–10:00")).getByRole("button", { name: "Ana Paula" })).toBeInTheDocument();
    await user.click(dia("Terça-feira"));
    expect(within(vaga("Carrinho 01", "08:00–10:00")).getByRole("button", { name: "Ana Paula" })).toBeInTheDocument();
    expect(mockApiFetch).toHaveBeenCalledWith("/api/admin/publicadores/ana", {
      method: "PUT",
      body: JSON.stringify({ nome: "Ana Paula", criancaOuIdoso: false }),
    });
  });

  it("marcar criança ou idoso deixa a 3ª pessoa completar a vaga e muda o destino ao mover", async () => {
    const user = await renderTela();
    const vagaDoCaio = () => vaga("Carrinho 01", "08:00–10:00");

    await user.click(within(vagaDoCaio()).getByRole("button", { name: "Caio" }));
    await user.click(within(barraDeAcoes()).getByRole("button", { name: "Editar pessoa" }));
    const modal = screen.getByRole("dialog", { name: "Editar pessoa" });
    await user.click(within(modal).getByRole("checkbox", { name: "Criança ou idoso (pode ser a 3ª pessoa da vaga)" }));
    await user.click(within(modal).getByRole("button", { name: "Salvar" }));

    expect(mockApiFetch).toHaveBeenCalledWith("/api/admin/publicadores/caio", {
      method: "PUT",
      body: JSON.stringify({ nome: "Caio", criancaOuIdoso: true }),
    });
    expect(within(vagaDoCaio()).getByRole("button", { name: "Caio (criança ou idoso)" })).toBeInTheDocument();
    expect(within(vagaDoCaio()).getByText("vaga completa")).toBeInTheDocument();
    expect(vagaDoCaio()).toHaveClass("bg-success-muted");
    expect(screen.getByText("Vagas com excesso").nextSibling).toHaveTextContent("0");
    expect(within(barraDeAcoes()).getByText("criança ou idoso")).toBeInTheDocument();

    // Movendo o Caio para uma vaga com 2, ela fica completa, sem aviso de excesso.
    await user.click(within(barraDeAcoes()).getByRole("button", { name: "Mover" }));
    await user.click(dia("Terça-feira"));
    const destino = screen.getByRole("button", { name: "Mover para Carrinho 01, Terça-feira, 08:00–10:00 (fica completa)" });
    expect(destino).toHaveClass("bg-success-muted");
    await user.click(destino);
    expect(screen.getByRole("dialog", { name: "Mover Caio?" })).not.toHaveTextContent("excesso");
  });

  describe("no tablet", () => {
    beforeEach(() => {
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: true,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }));
    });

    function grade(dia: string) {
      return within(screen.getByRole("region", { name: dia })).getByRole("table");
    }

    function celulaDa(tabela: HTMLElement, turno: string, coluna: number) {
      const linha = within(tabela).getByRole("rowheader", { name: turno }).closest("tr") as HTMLElement;
      return within(linha).getAllByRole("cell")[coluna];
    }

    it("mostra uma grade por dia com vaga, turnos nas linhas e os mesmos carrinhos nas colunas", async () => {
      await renderTela();

      expect(screen.getAllByRole("table")).toHaveLength(2);
      expect(screen.queryByRole("region", { name: "Quarta-feira" })).not.toBeInTheDocument();
      for (const dia of ["Segunda-feira", "Terça-feira"]) {
        expect(within(grade(dia)).getAllByRole("columnheader").map((th) => th.textContent)).toEqual([
          "Turno",
          "Carrinho 01",
          "Carrinho 02",
        ]);
      }
      expect(within(grade("Segunda-feira")).getAllByRole("rowheader").map((th) => th.textContent)).toEqual([
        "06:00–08:00",
        "08:00–10:00",
        "10:00–12:00",
      ]);

      const excesso = celulaDa(grade("Segunda-feira"), "08:00–10:00", 0);
      expect(within(excesso).getAllByRole("button", { name: /Ana|Bia|Caio/ })).toHaveLength(3);
      expect(excesso).toHaveClass("bg-destructive-muted");
      expect(celulaDa(grade("Terça-feira"), "08:00–10:00", 0)).toHaveClass("bg-success-muted");

      // Carrinho 01 não tem 06–08 na Segunda; Carrinho 02 não tem vaga na Terça: cinza, sem +.
      for (const naoConfigurada of [
        celulaDa(grade("Segunda-feira"), "06:00–08:00", 0),
        celulaDa(grade("Terça-feira"), "08:00–10:00", 1),
      ]) {
        expect(within(naoConfigurada).getByLabelText("Sem vaga")).toBeInTheDocument();
        expect(within(naoConfigurada).queryByRole("button")).not.toBeInTheDocument();
        expect(naoConfigurada).toHaveClass("bg-muted");
      }
    });

    it("move para outro carrinho no mesmo horário tocando na célula ao lado", async () => {
      const user = await renderTela();

      await user.click(within(celulaDa(grade("Segunda-feira"), "06:00–08:00", 1)).getByRole("button", { name: "Dani" }));
      await user.click(within(barraDeAcoes()).getByRole("button", { name: "Mover" }));
      const naoConfigurada = celulaDa(grade("Segunda-feira"), "06:00–08:00", 0);
      expect(within(naoConfigurada).queryByRole("button")).not.toBeInTheDocument();
      await user.click(
        within(celulaDa(grade("Segunda-feira"), "10:00–12:00", 0)).getByRole("button", {
          name: "Mover para Carrinho 01, Segunda-feira, 10:00–12:00 (fica com 1 pessoa)",
        }),
      );
      await user.click(within(screen.getByRole("dialog", { name: "Mover Dani?" })).getByRole("button", { name: "Mover" }));

      expect(within(celulaDa(grade("Segunda-feira"), "10:00–12:00", 0)).getByRole("button", { name: "Dani" })).toBeInTheDocument();
    });
  });
});

describe("RedirecionaParaEscala", () => {
  it("leva os links antigos de Revisão e Adicionar para a Escala", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/revisao/2026-10"]}>
        <Routes>
          <Route path="/admin/revisao/:mes" element={<RedirecionaParaEscala />} />
          <Route path="/admin/escalas/:mes" element={<EscalaFinal />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "Escala" })).toBeInTheDocument();
  });

  describe("envio dos publicadores", () => {
    function comEnvio(envio: { aberto: boolean } | null) {
      const padrao = mockApiFetch.getMockImplementation()!;
      mockApiFetch.mockImplementation(async (path, init) =>
        path === "/api/admin/escalas/2026-10/grade" ? { ...structuredClone(GRADE), envio } : padrao(path, init),
      );
    }

    it("fora da escala em envio, não mostra a faixa", async () => {
      comEnvio(null);
      await renderTela();

      expect(screen.queryByText("Envio aberto")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Fechar envio" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Reabrir envio" })).not.toBeInTheDocument();
    });

    it("fecha o envio com confirmação e depois pode reabrir", async () => {
      comEnvio({ aberto: true });
      const user = await renderTela();
      expect(screen.getByText("Envio aberto")).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Fechar envio" }));
      const confirmar = screen.getByRole("dialog", { name: "Fechar o envio?" });
      expect(chamadas("PUT")).toHaveLength(0);
      await user.click(within(confirmar).getByRole("button", { name: "Fechar envio" }));

      expect(await screen.findByText("Envio fechado")).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent("Envio fechado para os publicadores.");
      expect(chamadas("PUT")).toEqual([
        ["/api/admin/escalas/2026-10/envio", expect.objectContaining({ body: JSON.stringify({ aberto: false }) })],
      ]);

      await user.click(screen.getByRole("button", { name: "Reabrir envio" }));
      await user.click(
        within(screen.getByRole("dialog", { name: "Reabrir o envio?" })).getByRole("button", { name: "Reabrir envio" }),
      );

      expect(await screen.findByText("Envio aberto")).toBeInTheDocument();
      expect(chamadas("PUT")[1]).toEqual([
        "/api/admin/escalas/2026-10/envio",
        expect.objectContaining({ body: JSON.stringify({ aberto: true }) }),
      ]);
    });

    it("Voltar no modal não altera o envio", async () => {
      comEnvio({ aberto: true });
      const user = await renderTela();

      await user.click(screen.getByRole("button", { name: "Fechar envio" }));
      await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Voltar" }));

      expect(chamadas("PUT")).toHaveLength(0);
      expect(screen.getByText("Envio aberto")).toBeInTheDocument();
    });

    it("erro da API aparece no modal e o estado não muda", async () => {
      comEnvio({ aberto: true });
      const padrao = mockApiFetch.getMockImplementation()!;
      mockApiFetch.mockImplementation(async (path, init) => {
        if (init?.method === "PUT") throw new ApiError(400, "Só a escala em envio pode ser fechada.", null);
        return padrao(path, init);
      });
      const user = await renderTela();

      await user.click(screen.getByRole("button", { name: "Fechar envio" }));
      const modal = screen.getByRole("dialog");
      await user.click(within(modal).getByRole("button", { name: "Fechar envio" }));

      expect(await within(modal).findByText("Só a escala em envio pode ser fechada.")).toBeInTheDocument();
      expect(screen.getByText("Envio aberto")).toBeInTheDocument();
    });
  });
});

describe("EscalaFinal — compartilhar", () => {
  it("tem atalho para a versão de compartilhar do mês", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/escalas/2026-10"]}>
        <Routes>
          <Route path="/admin/escalas/:mes" element={<EscalaFinal />} />
        </Routes>
      </MemoryRouter>,
    );

    const link = await screen.findByRole("link", { name: /compartilhar/i });
    expect(link).toHaveAttribute("href", "/admin/escalas/2026-10/compartilhar");
  });
});

describe("EscalaFinal — mesma pessoa em dois carrinhos no mesmo horário", () => {
  // Ana em C1 Seg 08–10 e C1 Seg 10–12; C2 Seg 08–10 vazia e configurada.
  const GRADE_HORARIO = {
    mes: "2026-10",
    celulas: [
      celula(1, 1, 2, [pedido(1, "ana", "Ana", 2)]),
      celula(1, 1, 3, [pedido(2, "ana", "Ana", 2)]),
      celula(2, 1, 2, []),
    ],
  };

  beforeEach(() => {
    mockApiFetch.mockImplementation(async (path, init) => {
      if (path === "/api/admin/escalas/2026-10/grade") return structuredClone(GRADE_HORARIO);
      if (path === "/api/admin/publicadores") return [publicador("ana", "Ana", "ana"), publicador("bia", "Bia", "bia")];
      if (init?.method === "PATCH") return undefined;
      if (init?.method === "POST") {
        return solicitacaoCriada(init.body as string, [publicador("ana", "Ana", "ana")]);
      }
      throw new Error(`chamada inesperada: ${path}`);
    });
  });

  const AVISO = "Ana já está em Carrinho 01, Segunda-feira, 08:00–10:00, no mesmo horário.";

  it("mover para o horário em que a pessoa já está em outro carrinho só avisa, e deixa mover", async () => {
    const user = await renderTela();

    await user.click(within(vaga("Carrinho 01", "10:00–12:00")).getByRole("button", { name: "Ana" }));
    await user.click(within(barraDeAcoes()).getByRole("button", { name: "Mover" }));
    await user.click(screen.getByRole("button", { name: /^Mover para Carrinho 02, Segunda-feira, 08:00–10:00/ }));

    const modal = screen.getByRole("dialog", { name: "Mover Ana?" });
    expect(modal).toHaveTextContent(AVISO);
    await user.click(within(modal).getByRole("button", { name: "Mover" }));
    expect(chamadas("PATCH")).toHaveLength(1);
  });

  it("mover o próprio pedido para outro carrinho no mesmo horário não avisa", async () => {
    const user = await renderTela();

    await user.click(within(vaga("Carrinho 01", "08:00–10:00")).getByRole("button", { name: "Ana" }));
    await user.click(within(barraDeAcoes()).getByRole("button", { name: "Mover" }));
    await user.click(screen.getByRole("button", { name: /^Mover para Carrinho 02, Segunda-feira, 08:00–10:00/ }));

    expect(screen.getByRole("dialog", { name: "Mover Ana?" })).not.toHaveTextContent("no mesmo horário");
  });

  it("adicionar quem já está em outro carrinho no horário só avisa, e deixa adicionar", async () => {
    const user = await renderTela();

    await user.click(screen.getByRole("button", { name: "Adicionar pessoa em Carrinho 02, Segunda-feira, 08:00–10:00" }));
    const modal = screen.getByRole("dialog", { name: "Adicionar pessoa" });
    await user.click(await within(modal).findByRole("button", { name: /Bia/ }));
    expect(modal).not.toHaveTextContent("no mesmo horário");

    await user.click(within(modal).getByRole("button", { name: /Ana/ }));
    expect(modal).toHaveTextContent(AVISO);
    await user.click(within(modal).getByRole("button", { name: "Adicionar" }));
    expect(chamadas("POST")).toHaveLength(1);
  });
});

describe("EscalaFinal — data especial", () => {
  // Carrinho 03 só em 14/10 (Quarta); nenhum carrinho normal tem vaga na Quarta.
  const GRADE_ESPECIAL = {
    mes: "2026-10",
    celulas: [
      celula(1, 1, 2, [pedido(1, "ana", "Ana", 1)]),
      { ...celula(3, 3, 2, [pedido(2, "bia", "Bia", 1)]), carrinhoNome: "Feira", carrinhoDataEspecial: "2026-10-14" },
      { ...celula(3, 3, 3, []), carrinhoNome: "Feira", carrinhoDataEspecial: "2026-10-14" },
    ],
  };

  beforeEach(() => {
    mockApiFetch.mockImplementation(async (path, init) => {
      if (path === "/api/admin/escalas/2026-10/grade") return structuredClone(GRADE_ESPECIAL);
      if (init?.method === "PATCH") return undefined;
      throw new Error(`chamada inesperada: ${path}`);
    });
  });

  it("no celular, a data especial tem botão próprio depois de Sexta e o move vem da escala semanal", async () => {
    const user = await renderTela();

    const botoes = within(screen.getByRole("group", { name: "Dia da escala" })).getAllByRole("button");
    expect(botoes.map((b) => b.textContent)).toEqual(["Seg", "Ter", "Qua", "Qui", "Sex", "14/10"]);
    expect(dia("Quarta-feira")).toBeDisabled();

    await user.click(within(vaga("Carrinho 01", "08:00–10:00")).getByRole("button", { name: "Ana" }));
    await user.click(within(barraDeAcoes()).getByRole("button", { name: "Mover" }));
    await user.click(dia("Quarta-feira, 14/10, 1 vaga precisa de atenção"));

    expect(screen.getByText("Somente em 14/10")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "08:00–10:00" })).queryByText("Carrinho 01")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Mover para Feira, Quarta-feira, 10:00–12:00/ }));
    await user.click(within(screen.getByRole("dialog", { name: "Mover Ana?" })).getByRole("button", { name: "Mover" }));

    expect(chamadas("PATCH")).toHaveLength(1);
    expect(within(vaga("Feira", "10:00–12:00")).getByRole("button", { name: "Ana" })).toBeInTheDocument();
  });

  it("no tablet, a data especial vem numa seção própria só com os carrinhos dela", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    await renderTela();

    const secoes = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(secoes).toEqual(["Segunda-feira", "Quarta-feira, 14/10"]);
    const especial = screen.getByRole("region", { name: "Quarta-feira, 14/10" });
    expect(within(especial).getByText("Somente em 14/10")).toBeInTheDocument();
    expect(within(especial).getAllByRole("columnheader").map((th) => th.textContent)).toEqual(["Turno", "Feira"]);
    expect(within(screen.getByRole("region", { name: "Segunda-feira" })).queryByText("Feira")).not.toBeInTheDocument();
  });

  it("pedido antigo de carrinho especial em outro dia da semana fica na seção da data, numa linha com o dia", async () => {
    // A data do Feira mudou de 12/10 (Segunda) para 14/10: o pedido da Cris na Segunda continua.
    mockApiFetch.mockImplementation(async (path) => {
      if (path === "/api/admin/escalas/2026-10/grade") {
        return {
          mes: "2026-10",
          celulas: [
            celula(1, 3, 2, []),
            { ...celula(3, 1, 2, [pedido(3, "cris", "Cris", 1)], false), carrinhoNome: "Feira", carrinhoDataEspecial: "2026-10-14" },
            { ...celula(3, 3, 2, []), carrinhoNome: "Feira", carrinhoDataEspecial: "2026-10-14" },
          ],
        };
      }
      throw new Error(`chamada inesperada: ${path}`);
    });
    const user = await renderTela();

    // Na escala semanal o Feira não aparece, nem na Segunda nem na Quarta.
    expect(dia("Segunda-feira")).toBeDisabled();
    expect(within(screen.getByRole("region", { name: "08:00–10:00" })).queryByText("Feira")).not.toBeInTheDocument();

    await user.click(dia("Quarta-feira, 14/10, 1 vaga precisa de atenção"));
    expect(screen.getByText("Somente em 14/10")).toBeInTheDocument();
    expect(within(vaga("Feira", "Seg 08:00–10:00")).getByRole("button", { name: "Cris" })).toBeInTheDocument();
    expect(within(vaga("Feira", "08:00–10:00")).getByRole("button", { name: "Adicionar pessoa em Feira, Quarta-feira, 08:00–10:00" })).toBeInTheDocument();
  });

  it("no tablet, o pedido antigo fica na seção da data e o carrinho não vira coluna da semana", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    mockApiFetch.mockImplementation(async (path) => {
      if (path === "/api/admin/escalas/2026-10/grade") {
        return {
          mes: "2026-10",
          celulas: [
            celula(1, 1, 2, []),
            { ...celula(3, 1, 2, [pedido(3, "cris", "Cris", 1)], false), carrinhoNome: "Feira", carrinhoDataEspecial: "2026-10-14" },
            { ...celula(3, 3, 2, []), carrinhoNome: "Feira", carrinhoDataEspecial: "2026-10-14" },
          ],
        };
      }
      throw new Error(`chamada inesperada: ${path}`);
    });
    await renderTela();

    const segunda = screen.getByRole("region", { name: "Segunda-feira" });
    expect(within(segunda).getAllByRole("columnheader").map((th) => th.textContent)).toEqual(["Turno", "Carrinho 01"]);
    const especial = screen.getByRole("region", { name: "Quarta-feira, 14/10" });
    expect(within(especial).getAllByRole("rowheader").map((th) => th.textContent)).toEqual(["08:00–10:00", "Seg 08:00–10:00"]);
    expect(within(especial).getByRole("button", { name: "Cris" })).toBeInTheDocument();
  });

  it("pedido antigo de carrinho que virou especial em outro mês aparece com a data dele", async () => {
    // Feira passou a ser só em 16/12 (Quarta); o pedido de outubro, na Quarta, continua.
    mockApiFetch.mockImplementation(async (path) => {
      if (path === "/api/admin/escalas/2026-10/grade") {
        return {
          mes: "2026-10",
          celulas: [
            { ...celula(3, 3, 2, [pedido(3, "cris", "Cris", 1)], false), carrinhoNome: "Feira", carrinhoDataEspecial: "2026-12-16" },
          ],
        };
      }
      throw new Error(`chamada inesperada: ${path}`);
    });
    await renderTela();

    expect(dia("Quarta-feira")).toBeDisabled();
    expect(dia("Quarta-feira, 16/12, 1 vaga precisa de atenção")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Somente em 16/12")).toBeInTheDocument();
    expect(within(vaga("Feira", "08:00–10:00")).getByRole("button", { name: "Cris" })).toBeInTheDocument();
  });
});

describe("EscalaFinal — troca de mês", () => {
  function IrParaNovembro() {
    const navegar = useNavigate();
    return (
      <button type="button" onClick={() => navegar("/admin/escalas/2026-11")}>
        Ir para novembro
      </button>
    );
  }

  it("ao abrir outro mês, volta ao primeiro dia com vagas e tira a seleção", async () => {
    mockApiFetch.mockImplementation(async (path) => {
      if (path === "/api/admin/escalas/2026-10/grade") return structuredClone(GRADE);
      if (path === "/api/admin/escalas/2026-11/grade") return { ...structuredClone(GRADE), mes: "2026-11" };
      throw new Error(`chamada inesperada: ${path}`);
    });
    render(
      <MemoryRouter initialEntries={["/admin/escalas/2026-10"]}>
        <IrParaNovembro />
        <Routes>
          <Route path="/admin/escalas/:mes" element={<EscalaFinal />} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByRole("heading", { name: "Escala" });
    const user = userEvent.setup();

    await user.click(dia("Terça-feira"));
    await user.click(within(vaga("Carrinho 01", "08:00–10:00")).getByRole("button", { name: "Ana" }));
    expect(barraDeAcoes()).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Ir para novembro" }));
    await screen.findByText(/novembro/i, { selector: "p" });

    expect(dia(/^Segunda-feira/)).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("region", { name: "Ações do pedido selecionado" })).not.toBeInTheDocument();
  });
});

describe("EscalaFinal — filtro por publicador e sem pedidos", () => {
  // Duas Anas: só o usuário diferencia. Gil e a segunda Ana não têm pedidos.
  const CONTAS = [
    publicador("ana", "Ana", "ana"),
    publicador("ana2", "Ana", "ana.costa"),
    publicador("bia", "Bia", "bia"),
    publicador("caio", "Caio", "caio"),
    publicador("dani", "Dani", "dani"),
    publicador("edu", "Édu", "edu"),
    publicador("fabi", "Fabi", null),
    { ...publicador("gil", "Gil Souza", "gilzinho"), administrador: true },
  ];

  function gradeComEspecial() {
    const grade = structuredClone(GRADE);
    // Vem antes na resposta da API, mas a data especial fica no fim da lista.
    grade.celulas.unshift({
      ...celula(3, 1, 1, [{ ...pedido(8, "ana", "Ana", 3), origem: 2 }]),
      carrinhoNome: "Feira",
      carrinhoDataEspecial: "2026-10-12",
    } as (typeof grade.celulas)[number]);
    return grade;
  }

  let falhaNasContas = false;

  beforeEach(() => {
    falhaNasContas = false;
    mockApiFetch.mockImplementation(async (path, init) => {
      if (/^\/api\/admin\/escalas\/2026-1[01]\/grade$/.test(path)) return gradeComEspecial();
      if (path === "/api/admin/publicadores") {
        if (falhaNasContas) throw new ApiError(500, "Falhou");
        return structuredClone(CONTAS);
      }
      if (path === "/api/admin/escalas/2026-10/solicitacoes" && init?.method === "POST") {
        return solicitacaoCriada(init.body as string, CONTAS);
      }
      if (init?.method) return undefined;
      throw new Error(`chamada inesperada: ${path}`);
    });
  });

  async function filtrar(user: ReturnType<typeof userEvent.setup>, texto: string, opcao: RegExp) {
    await user.type(await screen.findByRole("searchbox", { name: "Filtrar por publicador" }), texto);
    const achados = screen.getByRole("list", { name: "Publicadores encontrados" });
    await user.click(within(achados).getByRole("button", { name: opcao }));
  }

  function vagasDe(nome: string) {
    return within(screen.getByRole("list", { name: `Vagas de ${nome}` })).getAllByRole("button");
  }

  it("mostra só as vagas da pessoa, por dia → turno → carrinho, com quem mais está em cada uma", async () => {
    const user = await renderTela();
    await filtrar(user, "ana", /^Ana ?ana · 3 pedidos$/);

    const vagas = vagasDe("Ana");
    expect(vagas).toHaveLength(3);
    expect(vagas[0]).toHaveTextContent("Segunda-feira · 08:00–10:00Carrinho 01Com: Bia, Caio");
    expect(vagas[1]).toHaveTextContent("Terça-feira · 08:00–10:00Carrinho 01Com: Fabi");
    expect(vagas[2]).toHaveTextContent("Segunda-feira, 12/10 · 06:00–08:00FeiraSomente em 12/10Ninguém mais nesta vaga");
    // Só o pedido da adição manual é identificado.
    expect(vagas.map((v) => v.textContent?.includes("Adicionado pelo administrador"))).toEqual([false, false, true]);
    expect(screen.queryByRole("group", { name: "Dia da escala" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Limpar filtro" }));
    expect(screen.getByRole("group", { name: "Dia da escala" })).toBeInTheDocument();
  });

  it("nomes repetidos aparecem separados pelo usuário, e quem não tem pedidos mostra isso", async () => {
    const user = await renderTela();
    await filtrar(user, "ANA", /ana\.costa · Sem pedidos/);
    expect(screen.getByText("Ana não tem pedidos nesta escala.")).toBeInTheDocument();
  });

  it("a busca ignora acentos e avisa quando não acha ninguém", async () => {
    const user = await renderTela();
    const campo = await screen.findByRole("searchbox", { name: "Filtrar por publicador" });
    await user.type(campo, "zzz");
    expect(screen.getByText("Ninguém encontrado.")).toBeInTheDocument();
    await user.clear(campo);
    await filtrar(user, "edu", /^Édu/);
    expect(vagasDe("Édu")).toHaveLength(1);
  });

  it("Mover traz a grade de volta no dia da pessoa e, depois, a lista dela atualizada", async () => {
    const user = await renderTela();
    await filtrar(user, "ana", /^Ana ?ana ·/);
    await user.click(vagasDe("Ana")[1]);
    await user.click(within(barraDeAcoes()).getByRole("button", { name: "Mover" }));

    expect(dia(/^Terça-feira/)).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("sai daqui")).toBeInTheDocument();
    await user.click(dia(/^Segunda-feira, \d+ vaga/));
    await user.click(screen.getByRole("button", { name: /^Mover para Carrinho 01, Segunda-feira, 10:00–12:00/ }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Mover" }));

    expect(chamadas("PATCH")).toHaveLength(1);
    const vagas = await waitForVagas("Ana");
    expect(vagas[1]).toHaveTextContent("Segunda-feira · 10:00–12:00");
  });

  async function waitForVagas(nome: string) {
    await screen.findByRole("list", { name: `Vagas de ${nome}` });
    return vagasDe(nome);
  }

  it("desistir de mover volta para a lista da pessoa", async () => {
    const user = await renderTela();
    await filtrar(user, "ana", /^Ana ?ana ·/);
    await user.click(vagasDe("Ana")[0]);
    await user.click(within(barraDeAcoes()).getByRole("button", { name: "Mover" }));
    await user.click(within(barraDeAcoes()).getByRole("button", { name: "Fechar" }));
    expect(vagasDe("Ana")).toHaveLength(3);
  });

  it("lista quem está sem pedidos e atualiza ao excluir o último pedido de alguém", async () => {
    const user = await renderTela();
    await user.click(await screen.findByRole("button", { name: "Ver publicadores sem pedidos (2)" }));
    const nomes = () =>
      within(screen.getByRole("list", { name: "Publicadores sem pedidos" }))
        .getAllByRole("listitem")
        .map((li) => li.textContent);
    // Só o nome, sem o usuário; administrador também aparece.
    expect(nomes()).toEqual(["Ana", "Gil Souza"]);
    await user.keyboard("{Escape}");

    await filtrar(user, "dani", /^Dani/);
    await user.click(vagasDe("Dani")[0]);
    await user.click(within(barraDeAcoes()).getByRole("button", { name: "Excluir pedido" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^Excluir/ }));

    await user.click(await screen.findByRole("button", { name: "Ver publicadores sem pedidos (3)" }));
    expect(nomes()).toContain("Dani");
  });

  it("adicionar alguém pelo + tira a pessoa dos sem pedidos", async () => {
    const user = await renderTela();
    await screen.findByRole("button", { name: "Ver publicadores sem pedidos (2)" });
    await user.click(screen.getByRole("button", { name: "Adicionar pessoa em Carrinho 01, Segunda-feira, 10:00–12:00" }));
    await user.click(await within(screen.getByRole("dialog")).findByRole("button", { name: /^Gil Souza/ }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Adicionar" }));
    expect(await screen.findByRole("button", { name: "Ver publicadores sem pedidos (1)" })).toBeInTheDocument();
  });

  it("Editar pessoa atualiza o nome também no filtro", async () => {
    const user = await renderTela();
    await filtrar(user, "dani", /^Dani/);
    await user.click(vagasDe("Dani")[0]);
    await user.click(within(barraDeAcoes()).getByRole("button", { name: "Editar pessoa" }));
    const nome = within(screen.getByRole("dialog")).getByRole("textbox", { name: /nome/i });
    await user.clear(nome);
    await user.type(nome, "Daniela");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Salvar" }));
    expect(await screen.findByRole("heading", { name: "Daniela" })).toBeInTheDocument();
    expect(vagasDe("Daniela")).toHaveLength(1);
  });

  it("se a lista de publicadores falhar, avisa e a grade continua funcionando", async () => {
    falhaNasContas = true;
    const user = await renderTela();
    expect(await screen.findByText(/Não foi possível carregar os publicadores/)).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.getByText("Sem pedidos").nextSibling).toHaveTextContent("–");
    await user.click(within(vaga("Carrinho 01", "08:00–10:00")).getByRole("button", { name: "Ana" }));
    expect(barraDeAcoes()).toBeInTheDocument();
  });

  it("trocar de mês tira o filtro", async () => {
    function IrParaNovembro() {
      const navegar = useNavigate();
      return <button onClick={() => navegar("/admin/escalas/2026-11")}>Ir para novembro</button>;
    }
    render(
      <MemoryRouter initialEntries={["/admin/escalas/2026-10"]}>
        <IrParaNovembro />
        <Routes>
          <Route path="/admin/escalas/:mes" element={<EscalaFinal />} />
        </Routes>
      </MemoryRouter>,
    );
    const user = userEvent.setup();
    await filtrar(user, "dani", /^Dani/);
    await user.click(screen.getByRole("button", { name: "Ir para novembro" }));
    await screen.findByText(/novembro/i, { selector: "p" });
    expect(screen.getByRole("group", { name: "Dia da escala" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Limpar filtro" })).not.toBeInTheDocument();
  });
});
