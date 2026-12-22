import { useState } from "react";
import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatarPedidos } from "./pedidosPorPessoa";
import { combinaComBusca, normalizar, type Publicador } from "./publicadores";

interface Props {
  publicadores: Publicador[];
  totais: Map<string, number>;
  /** A pessoa filtrada; null = escala inteira. */
  escolhido: Publicador | null;
  onEscolher: (publicadorId: string | null) => void;
}

/**
 * Filtro da Escala por publicador. A pessoa é escolhida na lista, e não pelo texto, porque
 * nomes repetidos são permitidos (regra 9) — o usuário diferencia.
 */
export function FiltroPublicador({ publicadores, totais, escolhido, onEscolher }: Props) {
  const [busca, setBusca] = useState("");

  if (escolhido) {
    return (
      <Card className="flex-row items-center justify-between gap-3 border-primary p-3">
        <div className="min-w-0">
          <h2 className="text-[1.05rem] font-bold break-words">{escolhido.nome}</h2>
          <span className="block text-sm text-muted-foreground">{formatarPedidos(totais.get(escolhido.id) ?? 0)}</span>
        </div>
        <Button type="button" variant="outline" autoFocus onClick={() => onEscolher(null)}>
          <XIcon aria-hidden />
          Limpar filtro
        </Button>
      </Card>
    );
  }

  const termo = normalizar(busca);
  const achados = termo ? publicadores.filter((p) => combinaComBusca(p, termo)) : [];

  return (
    <div className="flex flex-col gap-2">
      <Input
        type="search"
        aria-label="Filtrar por publicador"
        placeholder="Filtrar por nome ou usuário"
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        autoComplete="off"
      />
      {termo && achados.length === 0 && <p className="text-muted-foreground">Ninguém encontrado.</p>}
      {achados.length > 0 && (
        <ul className="grid max-h-64 gap-1 overflow-y-auto" aria-label="Publicadores encontrados">
          {achados.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => {
                  setBusca("");
                  onEscolher(p.id);
                }}
                className="flex min-h-11 w-full cursor-pointer flex-col items-start rounded-md border border-border bg-card px-3 py-1.5 text-left outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-primary/50"
              >
                <span className="font-medium">{p.nome}</span>
                <span className="text-[0.9rem] text-muted-foreground">
                  {p.usuario ?? "Sem usuário"} · {formatarPedidos(totais.get(p.id) ?? 0)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
