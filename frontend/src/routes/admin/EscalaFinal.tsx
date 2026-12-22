import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { HandHeartIcon, ShareIcon, XIcon } from "lucide-react";
import { apiFetch } from "../../api/client";
import { useTelaLarga } from "../../hooks/useTelaLarga";
import { formatarDataCurta, formatarMes } from "../../utils/formatacao";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { CelulaEscala, type ModoGestao } from "./components/CelulaEscala";
import { celulaDaSecao, gradePorDia, type SecaoDia } from "./components/gradePorDia";
import { FiltroPublicador } from "./components/FiltroPublicador";
import { ModalEditarNome, type PublicadorEmEdicao } from "./components/ModalEditarNome";
import {
  ModalAdicionar,
  ModalEnvio,
  ModalExcluir,
  ModalMover,
  type Exclusao,
  type Movimento,
} from "./components/ModaisEscala";
import { ModalSemPedidos } from "./components/ModalSemPedidos";
import { publicadoresSemPedido, totalPorPublicador, vagasDaPessoa } from "./components/pedidosPorPessoa";
import type { Publicador } from "./components/publicadores";
import { VagasDaPessoa } from "./components/VagasDaPessoa";
import {
  atualizarPessoa,
  chaveCelula,
  classeEstado,
  comPedido,
  descreverCelula,
  estadoVaga,
  localizarPedido,
  moverPedido,
  precisaAtencao,
  semPedido,
  type CelulaGrade,
  type EnvioEscala,
  type EscalaGradeResponse,
} from "./components/gradeEscala";

function pedeAtencao(c: CelulaGrade): boolean {
  return precisaAtencao(estadoVaga(c));
}

/**
 * Gestão da escala do mês pelo administrador, pensada para celular e
 * tablet. Mostra todas as vagas configuradas, inclusive as vazias, coloridas pelo estado
 * (regra 1): verde completa, vermelho com 1 pessoa ou com excesso — sem texto na célula.
 * "Toque para selecionar, toque para colocar": tocar num nome abre a barra de ações no rodapé
 * — Mover (a ação mais comum), Editar pessoa e, discreto, Excluir (último recurso). O "+" de
 * cada vaga adiciona alguém manualmente. A meta é só sinalização: mover ou adicionar avisa,
 * mas nunca bloqueia (regra 3), e o sistema nunca sugere quem mover ou excluir (regra 13).
 * Na escala em envio, uma faixa no topo mostra se os publicadores ainda podem enviar pedidos
 * e deixa o admin fechar ou reabrir o envio (PLANNING.md §4 — abre sozinho no dia 15).
 * Filtrando por um publicador, a grade dá lugar à lista das vagas dele e só volta para escolher
 * o destino de um mover; o resumo também abre a lista de quem está sem pedidos no mês.
 */
export default function EscalaFinal() {
  const { mes } = useParams<{ mes: string }>();
  const telaLarga = useTelaLarga();
  const [celulas, setCelulas] = useState<CelulaGrade[] | null>(null);
  const [envio, setEnvio] = useState<EnvioEscala | null>(null);
  const [alterandoEnvio, setAlterandoEnvio] = useState<boolean | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const [selecionadoId, setSelecionadoId] = useState<number | null>(null);
  const [escolhendoDestino, setEscolhendoDestino] = useState(false);
  const [movimento, setMovimento] = useState<Movimento | null>(null);
  const [exclusao, setExclusao] = useState<Exclusao | null>(null);
  const [adicionando, setAdicionando] = useState<CelulaGrade | null>(null);
  const [editandoNome, setEditandoNome] = useState<PublicadorEmEdicao | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [secaoEscolhida, setSecaoEscolhida] = useState<string | null>(null);

  const [publicadores, setPublicadores] = useState<Publicador[] | null>(null);
  const [erroPublicadores, setErroPublicadores] = useState(false);
  const [filtradoId, setFiltradoId] = useState<string | null>(null);
  const [vendoSemPedidos, setVendoSemPedidos] = useState(false);

  // Só o filtro e o "Sem pedidos" dependem das contas: se falhar, a gestão da escala continua.
  useEffect(() => {
    let cancelado = false;
    apiFetch<Publicador[]>("/api/admin/publicadores")
      .then((lista) => !cancelado && setPublicadores(lista))
      .catch(() => !cancelado && setErroPublicadores(true));
    return () => {
      cancelado = true;
    };
  }, []);

  useEffect(() => {
    if (!mes) {
      return;
    }

    let cancelado = false;
    setCarregando(true);
    setErro(null);
    // A tela continua montada ao trocar de mês: dia, filtro e seleção são do mês anterior.
    setSecaoEscolhida(null);
    setFiltradoId(null);
    setVendoSemPedidos(false);
    setSelecionadoId(null);
    setEscolhendoDestino(false);
    setAviso(null);

    apiFetch<EscalaGradeResponse>(`/api/admin/escalas/${mes}/grade`)
      .then((resposta) => {
        if (!cancelado) {
          setCelulas(resposta.celulas);
          setEnvio(resposta.envio ?? null);
        }
      })
      .catch(() => {
        if (!cancelado) {
          setErro("Não foi possível carregar a escala. Tente novamente.");
        }
      })
      .finally(() => {
        if (!cancelado) {
          setCarregando(false);
        }
      });

    return () => {
      cancelado = true;
    };
  }, [mes]);

  if (!mes) {
    return (
      <Alert variant="destructive">
        <AlertDescription>Mês da escala não informado na URL.</AlertDescription>
      </Alert>
    );
  }

  if (carregando) {
    return <p className="text-muted-foreground">Carregando escala…</p>;
  }

  if (erro) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{erro}</AlertDescription>
      </Alert>
    );
  }

  const lista = celulas ?? [];

  const faixaEnvio = envio && (
    <>
      <Card
        className={cn(
          "flex-row flex-wrap items-center justify-between gap-3 p-3",
          envio.aberto ? "border-success bg-success-muted" : "border-border-strong bg-muted",
        )}
      >
        <div className="min-w-0">
          <strong className="block">{envio.aberto ? "Envio aberto" : "Envio fechado"}</strong>
          <span className="block text-sm text-muted-foreground">
            {envio.aberto
              ? "Os publicadores ainda podem enviar e excluir pedidos."
              : "Os publicadores não podem enviar nem excluir pedidos."}
          </span>
        </div>
        <Button
          type="button"
          variant={envio.aberto ? "default" : "outline"}
          onClick={() => setAlterandoEnvio(!envio.aberto)}
        >
          {envio.aberto ? "Fechar envio" : "Reabrir envio"}
        </Button>
      </Card>
      <ModalEnvio
        mes={mes}
        abrir={alterandoEnvio}
        onFechar={() => setAlterandoEnvio(null)}
        onAlterado={(aberto) => {
          setEnvio({ aberto });
          setAlterandoEnvio(null);
          setAviso(aberto ? "Envio reaberto para os publicadores." : "Envio fechado para os publicadores.");
        }}
      />
    </>
  );

  if (lista.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <h1>Escala</h1>
        {faixaEnvio}
        <p role="status" className={cn("text-[0.95rem] font-semibold text-success", !aviso && "sr-only")}>
          {aviso}
        </p>
        <Card className="items-center gap-2 py-10 text-center text-muted-foreground">
          <strong className="block text-[1.1rem] text-foreground">Nenhuma vaga em {formatarMes(mes)}</strong>
          <span>
            Configure os turnos dos carrinhos em <Link to="/admin/carrinhos">Carrinhos</Link>.
          </span>
        </Card>
      </div>
    );
  }

  const selecionado = selecionadoId !== null ? localizarPedido(lista, selecionadoId) : null;
  const modo: ModoGestao = !selecionado ? "nenhum" : escolhendoDestino ? "destino" : "acoes";
  const chaveOrigem = selecionado ? chaveCelula(selecionado.celula) : null;

  const secoes = gradePorDia(lista);
  const secoesComVaga = secoes.filter((s) => s.celulas.length > 0);
  const pedidos = lista.flatMap((c) => c.publicadores);
  const incompletas = lista.filter((c) => estadoVaga(c) === "incompleta").length;
  const excedentes = lista.filter((c) => estadoVaga(c) === "excesso").length;

  const totais = totalPorPublicador(lista);
  const semPedidos = publicadores && publicadoresSemPedido(publicadores, totais);
  const filtrado = publicadores?.find((p) => p.id === filtradoId) ?? null;

  function filtrar(publicadorId: string | null) {
    setAviso(null);
    limparSelecao();
    setFiltradoId(publicadorId);
  }

  function escolherOndeColocar() {
    // Vindo da lista da pessoa, o celular abre a grade no dia de onde ela sai.
    if (filtrado) {
      const origem = secoes.find((s) => s.celulas.some((c) => chaveCelula(c) === chaveOrigem));
      setSecaoEscolhida(origem?.chave ?? null);
    }
    setEscolhendoDestino(true);
  }

  function limparSelecao() {
    setSelecionadoId(null);
    setEscolhendoDestino(false);
  }

  function tocarPedido(solicitacaoId: number) {
    setAviso(null);
    setEscolhendoDestino(false);
    setSelecionadoId((atual) => (atual === solicitacaoId ? null : solicitacaoId));
  }

  function escolherDestino(destino: CelulaGrade) {
    if (!selecionado) return;
    setMovimento({ pedido: selecionado.pedido, origem: selecionado.celula, destino });
  }

  function renderCelula(celula: CelulaGrade | undefined) {
    return (
      <CelulaEscala
        celula={celula}
        modo={modo}
        selecionadoId={selecionadoId}
        movendo={modo === "destino" && selecionado ? selecionado.pedido : null}
        ehOrigem={celula !== undefined && chaveCelula(celula) === chaveOrigem}
        onTocarPedido={tocarPedido}
        onEscolherDestino={escolherDestino}
        onAdicionar={(c) => {
          setAviso(null);
          setAdicionando(c);
        }}
      />
    );
  }

  /** Cor do estado da vaga; ao escolher destino, quem colore é o botão de cada vaga. */
  function corDaVaga(celula: CelulaGrade | undefined) {
    return celula !== undefined && modo !== "destino" && classeEstado(estadoVaga(celula));
  }

  /** "Somente em dd/mm" (regra 10a), na seção de data especial. */
  function somenteEm(secao: SecaoDia) {
    return (
      secao.dataEspecial && (
        <p className="text-sm font-semibold text-muted-foreground">Somente em {formatarDataCurta(secao.dataEspecial)}</p>
      )
    );
  }

  /** Tela larga: uma grade por dia, turnos nas linhas e carrinhos nas colunas (como Compartilhar). */
  function renderSecaoLarga(secao: SecaoDia) {
    const idTitulo = `secao-${secao.chave}`;
    return (
      <section key={secao.chave} aria-labelledby={idTitulo} className="flex flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 id={idTitulo}>{secao.rotulo}</h2>
          {somenteEm(secao)}
        </div>
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table className="table-fixed tabular-nums" style={{ minWidth: `${6 + secao.carrinhos.length * 10}rem` }}>
            <TableHeader>
              <TableRow>
                <TableHead className="w-24 border border-border">Turno</TableHead>
                {secao.carrinhos.map((carrinho) => (
                  <TableHead key={carrinho.carrinhoId} className="border border-border whitespace-normal">
                    {carrinho.nome}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {secao.linhas.map((linha) => (
                <TableRow key={`${linha.diaSemana}-${linha.turnoId}`}>
                  <TableCell asChild>
                    <th scope="row" className="bg-muted/60 p-2 text-left align-top text-sm font-semibold">
                      {linha.rotulo}
                    </th>
                  </TableCell>
                  {secao.carrinhos.map((carrinho) => {
                    const celula = celulaDaSecao(secao, carrinho.carrinhoId, linha);
                    return (
                      <TableCell
                        key={carrinho.carrinhoId}
                        className={cn("p-1.5 align-top whitespace-normal", celula ? corDaVaga(celula) : "bg-muted")}
                      >
                        {renderCelula(celula)}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>
    );
  }

  /**
   * Celular: um botão por dia da semana e por data especial; o dia escolhido mostra um bloco por
   * turno, com uma linha por carrinho que tem a vaga. Trocar de dia não desfaz a seleção, para
   * mover alguém para outro dia.
   */
  function renderCelular() {
    const secao = secoes.find((s) => s.chave === secaoEscolhida && s.celulas.length > 0) ?? secoesComVaga[0];
    return (
      <div className="flex flex-col gap-3">
        <div role="group" aria-label="Dia da escala" className="grid grid-cols-5 gap-1">
          {secoes.map((s) => {
            const atencao = s.celulas.filter(pedeAtencao).length;
            const ativo = s.chave === secao.chave;
            return (
              <button
                key={s.chave}
                type="button"
                aria-pressed={ativo}
                aria-label={`${s.rotulo}${
                  atencao > 0 ? `, ${atencao} ${atencao === 1 ? "vaga precisa" : "vagas precisam"} de atenção` : ""
                }`}
                disabled={s.celulas.length === 0}
                onClick={() => setSecaoEscolhida(s.chave)}
                className={cn(
                  "relative flex h-11 cursor-pointer items-center justify-center rounded-md border border-border-strong bg-card text-[0.95rem] font-semibold tabular-nums outline-none focus-visible:ring-[3px] focus-visible:ring-primary/50 disabled:cursor-not-allowed disabled:opacity-40",
                  ativo && "border-primary bg-primary text-primary-foreground",
                )}
              >
                {s.curto}
                {atencao > 0 && (
                  <span
                    aria-hidden
                    className="absolute top-1 right-1 size-2 rounded-full bg-destructive ring-1 ring-card"
                  />
                )}
              </button>
            );
          })}
        </div>
        {somenteEm(secao)}
        {secao.linhas.map((linha) => {
          const idTitulo = `linha-${secao.chave}-${linha.diaSemana}-${linha.turnoId}`;
          return (
            <section key={idTitulo} aria-labelledby={idTitulo} className="flex flex-col gap-1">
              <h2 id={idTitulo} className="text-base font-semibold tabular-nums">
                {linha.rotulo}
              </h2>
              <ul className="list-none overflow-hidden rounded-lg border border-border bg-card p-0">
                {secao.carrinhos.map((carrinho) => {
                  const celula = celulaDaSecao(secao, carrinho.carrinhoId, linha);
                  if (!celula) return null;
                  return (
                    <li
                      key={carrinho.carrinhoId}
                      className={cn("flex gap-3 border-t border-border p-2.5 first:border-t-0", corDaVaga(celula))}
                    >
                      <span className="w-[6.5rem] shrink-0 pt-2.5 text-sm font-semibold break-words">{carrinho.nome}</span>
                      <div className="min-w-0 flex-1">{renderCelula(celula)}</div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-3">
          <h1>Escala</h1>
          <Button asChild variant="outline">
            <Link to={`/admin/escalas/${mes}/compartilhar`}>
              <ShareIcon aria-hidden />
              Compartilhar
            </Link>
          </Button>
        </div>
        <p className="text-muted-foreground">
          {formatarMes(mes)}. Toque num nome para mover a pessoa de vaga. Meta: 2 pessoas por vaga, ou 3 com
          uma criança ou idoso
          <HandHeartIcon aria-hidden className="mx-1 inline size-4 align-[-0.15em]" />.
        </p>
      </div>

      {faixaEnvio}

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        <Card className="gap-1 p-3">
          <dt className="text-sm text-muted-foreground">Pedidos</dt>
          <dd className="m-0 text-[1.5rem] font-bold tabular-nums">{pedidos.length}</dd>
        </Card>
        <Card className="gap-1 p-3">
          <dt className="text-sm text-muted-foreground">Vagas com 1 pessoa</dt>
          <dd className="m-0 text-[1.5rem] font-bold tabular-nums">{incompletas}</dd>
        </Card>
        <Card className="gap-1 p-3">
          <dt className="text-sm text-muted-foreground">Vagas com excesso</dt>
          <dd className="m-0 text-[1.5rem] font-bold tabular-nums">{excedentes}</dd>
        </Card>
        <Card className="relative gap-1 p-3">
          <dt className="text-sm text-muted-foreground">Sem pedidos</dt>
          <dd className="m-0 text-[1.5rem] font-bold tabular-nums">
            {semPedidos ? (
              // O after estende o toque ao cartão inteiro.
              <button
                type="button"
                aria-label={`Ver publicadores sem pedidos (${semPedidos.length})`}
                onClick={() => setVendoSemPedidos(true)}
                className="cursor-pointer text-primary underline underline-offset-4 outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:after:ring-[3px] focus-visible:after:ring-primary/50"
              >
                {semPedidos.length}
              </button>
            ) : (
              "–"
            )}
          </dd>
        </Card>
      </dl>

      {publicadores && (
        <FiltroPublicador publicadores={publicadores} totais={totais} escolhido={filtrado} onEscolher={filtrar} />
      )}
      {erroPublicadores && (
        <Alert variant="destructive">
          <AlertDescription>
            Não foi possível carregar os publicadores: o filtro e a lista de quem está sem pedidos não estão
            disponíveis. Recarregue a página para tentar de novo.
          </AlertDescription>
        </Alert>
      )}

      <p role="status" className={cn("text-[0.95rem] font-semibold text-success", !aviso && "sr-only")}>
        {aviso}
      </p>

      {filtrado && modo !== "destino" ? (
        <VagasDaPessoa
          nome={filtrado.nome}
          vagas={vagasDaPessoa(secoes, filtrado.id)}
          selecionadoId={selecionadoId}
          onTocarPedido={tocarPedido}
        />
      ) : telaLarga ? (
        secoesComVaga.map(renderSecaoLarga)
      ) : (
        renderCelular()
      )}

      {selecionado && (
        <>
          {/* Espaço para a barra fixa não cobrir as últimas vagas. */}
          <div aria-hidden className="h-44" />
          <div
            role="region"
            aria-label="Ações do pedido selecionado"
            className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card shadow-[0_-4px_16px_rgb(0_0_0/0.08)]"
          >
            <div className="mx-auto flex max-w-4xl flex-col gap-3 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <strong className="block truncate text-[1.05rem]">
                    {selecionado.pedido.publicadorNome}
                    {selecionado.pedido.criancaOuIdoso && (
                      <span className="ml-2 text-sm font-normal text-muted-foreground">criança ou idoso</span>
                    )}
                  </strong>
                  <span className="block text-sm text-muted-foreground">
                    {modo === "destino"
                      ? `Toque na vaga para onde ${selecionado.pedido.publicadorNome} vai.`
                      : `${descreverCelula(selecionado.celula)} · ${selecionado.pedido.totalNaEscala} ${
                          selecionado.pedido.totalNaEscala === 1 ? "pedido" : "pedidos"
                        } nesta escala`}
                  </span>
                </div>
                <Button type="button" variant="ghost" size="icon" aria-label="Fechar" onClick={limparSelecao}>
                  <XIcon aria-hidden />
                </Button>
              </div>
              {modo === "acoes" && (
                // Esquerda: Editar pessoa e, embaixo, o Excluir discreto. Direita: Mover, a ação principal.
                <div className="flex items-start gap-3">
                  <div className="flex flex-col items-start gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      onClick={() =>
                        setEditandoNome({
                          id: selecionado.pedido.publicadorId,
                          nome: selecionado.pedido.publicadorNome,
                          criancaOuIdoso: selecionado.pedido.criancaOuIdoso,
                        })
                      }
                    >
                      Editar pessoa
                    </Button>
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      className="h-auto px-1 py-1 text-[0.85rem] font-normal text-destructive"
                      onClick={() => setExclusao({ pedido: selecionado.pedido, celula: selecionado.celula })}
                    >
                      Excluir pedido
                    </Button>
                  </div>
                  <Button type="button" size="lg" className="flex-1" onClick={escolherOndeColocar}>
                    Mover
                  </Button>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      <ModalSemPedidos
        mes={mes}
        aberto={vendoSemPedidos}
        publicadores={semPedidos ?? []}
        onFechar={() => setVendoSemPedidos(false)}
      />

      <ModalMover
        movimento={movimento}
        celulas={celulas ?? []}
        onFechar={() => setMovimento(null)}
        onMovido={(m) => {
          setCelulas((atual) => (atual ? moverPedido(atual, m.pedido.solicitacaoId, chaveCelula(m.destino)) : atual));
          setMovimento(null);
          limparSelecao();
          setAviso(`${m.pedido.publicadorNome} agora está em ${descreverCelula(m.destino)}.`);
        }}
      />

      <ModalExcluir
        exclusao={exclusao}
        onFechar={() => setExclusao(null)}
        onExcluido={(ex) => {
          setCelulas((atual) => (atual ? semPedido(atual, ex.pedido.solicitacaoId) : atual));
          setExclusao(null);
          limparSelecao();
          setAviso(`Pedido de ${ex.pedido.publicadorNome} excluído.`);
        }}
      />

      <ModalAdicionar
        mes={mes}
        celula={adicionando}
        celulas={celulas ?? []}
        onFechar={() => setAdicionando(null)}
        onAdicionado={(celula, criada) => {
          setCelulas((atual) =>
            atual
              ? atualizarPessoa(
                  comPedido(atual, chaveCelula(celula), {
                    solicitacaoId: criada.id,
                    publicadorId: criada.publicadorId,
                    publicadorNome: criada.publicadorNome,
                    origem: criada.origem,
                    criancaOuIdoso: criada.criancaOuIdoso,
                  }),
                  criada.publicadorId,
                  { criancaOuIdoso: criada.criancaOuIdoso },
                )
              : atual,
          );
          setAdicionando(null);
          setAviso(`${criada.publicadorNome} adicionado em ${descreverCelula(celula)}.`);
        }}
      />

      <ModalEditarNome
        publicador={editandoNome}
        onFechar={() => setEditandoNome(null)}
        onSalvo={({ id, nome, criancaOuIdoso }) => {
          setCelulas((atual) => (atual ? atualizarPessoa(atual, id, { publicadorNome: nome, criancaOuIdoso }) : atual));
          setPublicadores((atual) => atual?.map((p) => (p.id === id ? { ...p, nome, criancaOuIdoso } : p)) ?? null);
          setEditandoNome(null);
        }}
      />
    </div>
  );
}
