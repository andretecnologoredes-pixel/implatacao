"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  montarArvoreSubitens,
  reordenar,
  type CriticidadeTarefa,
  type StatusTarefa,
  type SubItemBase,
  type SubItemNo,
} from "@/lib/kanban/pure";

export interface ColunaKanban {
  id: string;
  nome: string;
  posicao: number;
}

export interface PerfilMembro {
  id: string;
  nome: string;
}

export interface TarefaKanban {
  id: string;
  titulo: string;
  responsible_id: string;
  status: StatusTarefa;
  data_limite: string | null;
  criticidade: CriticidadeTarefa;
  ordem: number;
  descricao: string | null;
  concluida_em: string | null;
  cancelada_em: string | null;
  created_by: string | null;
  envolvidos: string[];
  coluna_id: string | null;
}

export interface QuadroResumo {
  id: string;
  nome: string;
}

interface KanbanBoardProps {
  quadroNome: string;
  quadroAtivoId?: string;
  quadros?: QuadroResumo[];
  colunas: ColunaKanban[];
  tarefasIniciais: TarefaKanban[];
  itensIniciais: SubItemBase[];
  membros: PerfilMembro[];
  usuarioAtualId: string;
}

const COR_CRITICIDADE: Record<CriticidadeTarefa, string> = {
  normal: "bg-slate-100 text-slate-700",
  urgente: "bg-amber-100 text-amber-800",
  critico: "bg-rose-100 text-rose-800",
};

function normalizarBusca(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function KanbanBoard({
  quadroNome,
  quadroAtivoId,
  quadros = [],
  colunas,
  tarefasIniciais,
  itensIniciais,
  membros,
  usuarioAtualId,
}: KanbanBoardProps) {
  const [tarefas, setTarefas] = useState<TarefaKanban[]>(tarefasIniciais);
  const [itens, setItens] = useState<SubItemBase[]>(itensIniciais);
  const [arrastandoId, setArrastandoId] = useState<string | null>(null);
  const [alvoColunaId, setAlvoColunaId] = useState<string | null>(null);
  const [erroBanner, setErroBanner] = useState<string | null>(null);
  const router = useRouter();

  // Busca e navegação no celular (uma coluna por vez)
  const [busca, setBusca] = useState("");
  const [colunaMobileId, setColunaMobileId] = useState<string | null>(null);

  // Estado de criação rápida
  const [colunaNovaTarefa, setColunaNovaTarefa] = useState<string | null>(null);
  const [novoTitulo, setNovoTitulo] = useState("");
  const [novoResponsavel, setNovoResponsavel] = useState(usuarioAtualId);
  const [novaCriticidade, setNovaCriticidade] = useState<CriticidadeTarefa>("normal");
  const [salvandoNovo, setSalvandoNovo] = useState(false);

  // Modal de detalhes / sub-itens
  const [tarefaAbertaId, setTarefaAbertaId] = useState<string | null>(null);
  const [novoSubitemTitulo, setNovoSubitemTitulo] = useState("");
  const [subitemPaiId, setSubitemPaiId] = useState<string | null>(null);

  const colunasOrdenadas = useMemo(
    () => [...colunas].sort((a, b) => a.posicao - b.posicao),
    [colunas]
  );

  const mapaMembros = useMemo(
    () => new Map(membros.map((m) => [m.id, m.nome])),
    [membros]
  );

  const termoBusca = normalizarBusca(busca);

  const tarefasVisiveis = useMemo(() => {
    const ativas = tarefas.filter((t) => !t.cancelada_em);
    if (!termoBusca) return ativas;
    return ativas.filter((t) => {
      const alvo = normalizarBusca(
        [t.titulo, t.descricao ?? "", mapaMembros.get(t.responsible_id) ?? ""].join(" ")
      );
      return alvo.includes(termoBusca);
    });
  }, [tarefas, termoBusca, mapaMembros]);

  const contagemPorColuna = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const t of tarefasVisiveis) {
      if (!t.coluna_id) continue;
      mapa.set(t.coluna_id, (mapa.get(t.coluna_id) ?? 0) + 1);
    }
    return mapa;
  }, [tarefasVisiveis]);

  const colunaMobileAtiva =
    colunasOrdenadas.find((c) => c.id === colunaMobileId)?.id ?? colunasOrdenadas[0]?.id ?? null;

  const mapaColunas = useMemo(
    () => new Map(colunas.map((c) => [c.id, c.nome])),
    [colunas]
  );

  const tarefaAberta = useMemo(
    () => tarefas.find((t) => t.id === tarefaAbertaId) ?? null,
    [tarefas, tarefaAbertaId]
  );

  const arvoreSubitensAberta = useMemo(() => {
    if (!tarefaAberta) return [];
    const doCartao = itens.filter((i) => i.task_id === tarefaAberta.id);
    return montarArvoreSubitens(doCartao);
  }, [itens, tarefaAberta]);

  async function persistirOrdem(colunaId: string, idsOrdenados: string[], snapshotAnterior: TarefaKanban[]) {
    try {
      const resp = await fetch("/api/tasks/ordem", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coluna_id: colunaId, ids: idsOrdenados }),
      });
      if (!resp.ok) {
        const json = await resp.json().catch(() => ({}));
        throw new Error(json.error ?? "Falha ao mover cartão.");
      }
    } catch (err) {
      setTarefas(snapshotAnterior);
      setErroBanner(err instanceof Error ? err.message : "Erro ao salvar posição.");
    }
  }

  function handleDrop(colunaDestinoId: string, antesDeId: string | null) {
    if (!arrastandoId) return;
    const snapshot = tarefas;
    const resultado = reordenar(
      tarefas,
      arrastandoId,
      colunaDestinoId,
      antesDeId,
      colunasOrdenadas
    );
    setTarefas(resultado.lista);
    setArrastandoId(null);
    setAlvoColunaId(null);
    setErroBanner(null);
    void persistirOrdem(colunaDestinoId, resultado.coluna, snapshot);
  }

  function handleMoverParaColuna(taskId: string, colunaDestinoId: string) {
    const tarefa = tarefas.find((t) => t.id === taskId);
    if (!tarefa || tarefa.coluna_id === colunaDestinoId) return;
    const snapshot = tarefas;
    const resultado = reordenar(tarefas, taskId, colunaDestinoId, null, colunasOrdenadas);
    setTarefas(resultado.lista);
    setErroBanner(null);
    void persistirOrdem(colunaDestinoId, resultado.coluna, snapshot);
  }

  async function handleCriarCartao(e: React.FormEvent) {
    e.preventDefault();
    if (!colunaNovaTarefa || !novoTitulo.trim() || salvandoNovo) return;
    setSalvandoNovo(true);
    setErroBanner(null);

    try {
      const resp = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          titulo: novoTitulo.trim(),
          responsible_id: novoResponsavel || usuarioAtualId,
          criticidade: novaCriticidade,
          coluna_id: colunaNovaTarefa,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error ?? "Erro ao criar cartão.");

      setTarefas((prev) => [...prev, json.data]);
      setNovoTitulo("");
      setColunaNovaTarefa(null);
    } catch (err) {
      setErroBanner(err instanceof Error ? err.message : "Erro ao criar cartão.");
    } finally {
      setSalvandoNovo(false);
    }
  }

  async function handleCriarSubitem(e: React.FormEvent) {
    e.preventDefault();
    if (!tarefaAberta || !novoSubitemTitulo.trim()) return;

    try {
      const resp = await fetch(`/api/tasks/${tarefaAberta.id}/itens`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          titulo: novoSubitemTitulo.trim(),
          parent_id: subitemPaiId ?? undefined,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error ?? "Erro ao adicionar sub-item.");

      setItens((prev) => [...prev, json.data]);
      setNovoSubitemTitulo("");
      setSubitemPaiId(null);
    } catch (err) {
      setErroBanner(err instanceof Error ? err.message : "Erro ao adicionar sub-item.");
    }
  }

  async function handleAlternarSubitem(item: SubItemBase) {
    if (!tarefaAberta) return;
    const proximoValor = !item.concluido;
    const snapshot = itens;

    setItens((prev) =>
      prev.map((i) => (i.id === item.id ? { ...i, concluido: proximoValor } : i))
    );

    try {
      const resp = await fetch(`/api/tasks/${tarefaAberta.id}/itens/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ concluido: proximoValor }),
      });
      if (!resp.ok) {
        const json = await resp.json().catch(() => ({}));
        throw new Error(json.error ?? "Erro ao atualizar sub-item.");
      }
    } catch (err) {
      setItens(snapshot);
      setErroBanner(err instanceof Error ? err.message : "Erro ao atualizar sub-item.");
    }
  }

  async function handleExcluirCartao(taskId: string) {
    const snapshot = tarefas;
    setTarefas((prev) => prev.filter((t) => t.id !== taskId));
    setTarefaAbertaId(null);

    try {
      const resp = await fetch(`/api/tasks/${taskId}`, { method: "DELETE" });
      if (!resp.ok) {
        const json = await resp.json().catch(() => ({}));
        throw new Error(json.error ?? "Sem permissão para excluir.");
      }
    } catch (err) {
      setTarefas(snapshot);
      setErroBanner(err instanceof Error ? err.message : "Erro ao excluir cartão.");
    }
  }

  function renderizarNosSubitens(nos: SubItemNo<SubItemBase>[]) {
    return nos.map((no) => (
      <div key={no.item.id} className="space-y-1">
        <div
          className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm"
          style={{ marginLeft: `${(no.nivel - 1) * 16}px` }}
        >
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={no.item.concluido}
              onChange={() => void handleAlternarSubitem(no.item)}
              className="h-4 w-4 rounded border-slate-300"
            />
            <span className={no.item.concluido ? "text-slate-400 line-through" : "text-slate-800"}>
              {no.item.titulo}
            </span>
          </label>
          {no.nivel < 3 && (
            <button
              type="button"
              onClick={() => setSubitemPaiId(no.item.id)}
              className="shrink-0 text-xs text-sky-700 hover:underline"
            >
              + sub-item
            </button>
          )}
        </div>
        {no.filhos.length > 0 && renderizarNosSubitens(no.filhos)}
      </div>
    ));
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-100 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white shadow-sm md:static">
        <div className="flex flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:justify-between md:gap-4 md:px-6 md:py-4">
          <div className={`min-w-0 ${quadros.length > 1 ? "hidden md:block" : ""}`}>
            <h1 className="truncate text-base font-semibold text-slate-900 md:text-lg">
              {quadroNome}
            </h1>
            <p className="hidden text-xs text-slate-500 md:block">
              Arraste os cartões entre colunas para atualizar o status automaticamente
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center md:shrink-0">
            {quadros.length > 1 && (
              <select
                aria-label="Quadro"
                value={quadroAtivoId ?? ""}
                onChange={(e) => {
                  setBusca("");
                  setColunaMobileId(null);
                  router.push(`/?quadro=${encodeURIComponent(e.target.value)}`);
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-base text-slate-800 sm:w-auto md:py-1.5 md:text-sm"
              >
                {quadros.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.nome}
                  </option>
                ))}
              </select>
            )}
            <div className="relative">
              <input
                type="search"
                inputMode="search"
                placeholder="Buscar cartões..."
                aria-label="Buscar cartões"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-base placeholder:text-slate-400 sm:w-64 md:py-1.5 md:text-sm"
              />
            </div>
          </div>
        </div>

        {!termoBusca && colunasOrdenadas.length > 0 && (
          <nav
            aria-label="Colunas"
            className="flex gap-2 overflow-x-auto px-4 pb-3 md:hidden"
          >
            {colunasOrdenadas.map((coluna) => {
              const ativa = coluna.id === colunaMobileAtiva;
              return (
                <button
                  key={coluna.id}
                  type="button"
                  onClick={(e) => {
                    setColunaMobileId(coluna.id);
                    e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
                  }}
                  aria-pressed={ativa}
                  className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                    ativa
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-300 bg-white text-slate-700"
                  }`}
                >
                  {coluna.nome}
                  <span
                    className={`rounded-full px-1.5 text-[11px] ${
                      ativa ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {contagemPorColuna.get(coluna.id) ?? 0}
                  </span>
                </button>
              );
            })}
          </nav>
        )}

        {termoBusca && (
          <p className="px-4 pb-3 text-xs text-slate-500 md:hidden">
            {tarefasVisiveis.length === 0
              ? "Nenhum cartão encontrado."
              : `${tarefasVisiveis.length} cartão(ões) encontrado(s) em todas as colunas.`}
          </p>
        )}
      </header>

      {erroBanner && (
        <div className="mx-3 mt-3 flex items-center justify-between gap-3 rounded-md md:mx-6 md:mt-4 border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
          <span>{erroBanner}</span>
          <button
            type="button"
            onClick={() => setErroBanner(null)}
            className="font-medium underline"
          >
            Fechar
          </button>
        </div>
      )}

      <main className="flex flex-1 flex-col gap-4 p-3 md:flex-row md:overflow-x-auto md:p-6">
        {colunasOrdenadas.map((coluna) => {
          const cartoesColuna = tarefasVisiveis
            .filter((t) => t.coluna_id === coluna.id)
            .sort((a, b) => a.ordem - b.ordem);

          // No celular: sem busca, mostra só a coluna escolhida nas abas;
          // com busca, mostra todas as colunas que têm resultados.
          const visivelNoCelular = termoBusca
            ? cartoesColuna.length > 0
            : coluna.id === colunaMobileAtiva;

          return (
            <section
              key={coluna.id}
              onDragOver={(e) => {
                e.preventDefault();
                setAlvoColunaId(coluna.id);
              }}
              onDragLeave={() => setAlvoColunaId(null)}
              onDrop={(e) => {
                e.preventDefault();
                handleDrop(coluna.id, null);
              }}
              className={`${visivelNoCelular ? "flex" : "hidden"} w-full flex-col rounded-xl border bg-slate-50 p-3 transition md:flex md:w-80 md:shrink-0 ${
                alvoColunaId === coluna.id ? "border-sky-500 bg-sky-50/40" : "border-slate-200"
              }`}
            >
              <div className="mb-3 flex items-center justify-between px-1">
                <h2 className="text-sm font-semibold text-slate-800">{coluna.nome}</h2>
                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-700">
                  {cartoesColuna.length}
                </span>
              </div>

              <div className="flex flex-1 flex-col gap-2.5">
                {cartoesColuna.map((cartao) => {
                  const totalItens = itens.filter((i) => i.task_id === cartao.id);
                  const concluidos = totalItens.filter((i) => i.concluido).length;

                  return (
                    <article
                      key={cartao.id}
                      draggable
                      onDragStart={() => setArrastandoId(cartao.id)}
                      onDragEnd={() => {
                        setArrastandoId(null);
                        setAlvoColunaId(null);
                      }}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleDrop(coluna.id, cartao.id);
                      }}
                      onClick={() => setTarefaAbertaId(cartao.id)}
                      className="cursor-pointer rounded-lg border border-slate-200 bg-white p-3 shadow-sm transition hover:border-slate-300 hover:shadow active:bg-slate-50"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span
                          className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                            COR_CRITICIDADE[cartao.criticidade]
                          }`}
                        >
                          {cartao.criticidade}
                        </span>
                        {cartao.data_limite && (
                          <span className="text-[11px] text-slate-500">
                            Prazo: {cartao.data_limite}
                          </span>
                        )}
                      </div>

                      <h3 className="break-words text-sm font-medium text-slate-900">{cartao.titulo}</h3>

                      <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                        <span>{mapaMembros.get(cartao.responsible_id) ?? "Responsável"}</span>
                        {totalItens.length > 0 && (
                          <span>
                            Checklist: {concluidos}/{totalItens.length}
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              {colunaNovaTarefa === coluna.id ? (
                <form onSubmit={handleCriarCartao} className="mt-3 space-y-2 rounded-lg border border-slate-200 bg-white p-2.5">
                  <input
                    type="text"
                    placeholder="Título do cartão..."
                    value={novoTitulo}
                    onChange={(e) => setNovoTitulo(e.target.value)}
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-base md:text-sm"
                    autoFocus
                  />
                  <div className="flex gap-2">
                    <select
                      value={novoResponsavel}
                      onChange={(e) => setNovoResponsavel(e.target.value)}
                      className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs"
                    >
                      {membros.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nome}
                        </option>
                      ))}
                    </select>
                    <select
                      value={novaCriticidade}
                      onChange={(e) => setNovaCriticidade(e.target.value as CriticidadeTarefa)}
                      className="rounded border border-slate-300 px-2 py-1 text-xs"
                    >
                      <option value="normal">Normal</option>
                      <option value="urgente">Urgente</option>
                      <option value="critico">Crítico</option>
                    </select>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setColunaNovaTarefa(null)}
                      className="rounded px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={salvandoNovo}
                      className="rounded bg-slate-900 px-3 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      {salvandoNovo ? "Salvando..." : "Adicionar"}
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setColunaNovaTarefa(coluna.id);
                    setNovoResponsavel(usuarioAtualId);
                  }}
                  className="mt-3 rounded-lg border border-dashed border-slate-300 py-2 text-xs font-medium text-slate-600 hover:border-slate-400 hover:bg-white"
                >
                  + Novo cartão
                </button>
              )}
            </section>
          );
        })}
      </main>

      {tarefaAberta && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4"
          onClick={() => {
            setTarefaAbertaId(null);
            setSubitemPaiId(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl sm:max-h-[90vh] sm:rounded-xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <span className="text-xs uppercase tracking-wide text-slate-400">
                  Status: {tarefaAberta.status}
                </span>
                <h2 className="break-words text-lg font-semibold text-slate-900">
                  {tarefaAberta.titulo}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setTarefaAbertaId(null)}
                className="shrink-0 rounded px-2 py-1 text-sm text-slate-500 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            <dl className="mb-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
              <div>
                <dt className="text-slate-400">Coluna</dt>
                <dd className="font-medium text-slate-800">
                  {(tarefaAberta.coluna_id && mapaColunas.get(tarefaAberta.coluna_id)) ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Responsável</dt>
                <dd className="font-medium text-slate-800">
                  {mapaMembros.get(tarefaAberta.responsible_id) ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Prazo</dt>
                <dd className="font-medium text-slate-800">{tarefaAberta.data_limite ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Criticidade</dt>
                <dd>
                  <span
                    className={`inline-block rounded px-2 py-0.5 text-[11px] font-medium ${
                      COR_CRITICIDADE[tarefaAberta.criticidade]
                    }`}
                  >
                    {tarefaAberta.criticidade}
                  </span>
                </dd>
              </div>
            </dl>

            {/* No celular o arrastar não funciona: permite mover pelo seletor */}
            <label className="mb-4 block md:hidden">
              <span className="mb-1 block text-xs text-slate-400">Mover para coluna</span>
              <select
                value={tarefaAberta.coluna_id ?? ""}
                onChange={(e) => handleMoverParaColuna(tarefaAberta.id, e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-base text-slate-800"
              >
                {colunasOrdenadas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </label>

            {tarefaAberta.descricao && (
              <p className="mb-4 whitespace-pre-line break-words rounded bg-slate-50 p-3 text-sm text-slate-700">
                {tarefaAberta.descricao}
              </p>
            )}

            <div className="mb-4">
              <h3 className="mb-2 text-sm font-semibold text-slate-800">Checklist / Sub-itens</h3>
              <div className="space-y-1.5">
                {arvoreSubitensAberta.length > 0 ? (
                  renderizarNosSubitens(arvoreSubitensAberta)
                ) : (
                  <p className="text-xs text-slate-400">Nenhum sub-item cadastrado.</p>
                )}
              </div>

              <form onSubmit={handleCriarSubitem} className="mt-3 flex gap-2">
                <input
                  type="text"
                  placeholder={
                    subitemPaiId ? "Título do sub-item filho..." : "Adicionar item ao checklist..."
                  }
                  value={novoSubitemTitulo}
                  onChange={(e) => setNovoSubitemTitulo(e.target.value)}
                  className="min-w-0 flex-1 rounded border border-slate-300 px-3 py-1.5 text-base md:text-sm"
                />
                <button
                  type="submit"
                  className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  Incluir
                </button>
              </form>
            </div>

            <div className="flex justify-between border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={() => void handleExcluirCartao(tarefaAberta.id)}
                className="rounded px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
              >
                Excluir cartão
              </button>
              <button
                type="button"
                onClick={() => setTarefaAbertaId(null)}
                className="rounded bg-slate-100 px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200"
              >
                Concluir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
