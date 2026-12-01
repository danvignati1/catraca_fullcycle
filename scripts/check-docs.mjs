#!/usr/bin/env node
// Checagem de docs (Node puro, sem dependências):
// 1) docs/state.json existe, é JSON válido e todo `latestReport` não nulo aponta para arquivo existente;
// 2) cada docs/features/*/reports/*.md rastreado pelo git aparece em exatamente 1 commit (relatórios imutáveis).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];

const statePath = path.join(root, 'docs', 'state.json');
if (!existsSync(statePath)) {
  errors.push('docs/state.json não existe');
} else {
  let state;
  try {
    state = JSON.parse(readFileSync(statePath, 'utf8'));
  } catch (err) {
    errors.push(`docs/state.json não é JSON válido: ${err.message}`);
  }
  if (state) {
    const reports = [];
    const walk = (node, where) => {
      if (Array.isArray(node)) node.forEach((v, i) => walk(v, `${where}[${i}]`));
      else if (node && typeof node === 'object') {
        for (const [k, v] of Object.entries(node)) {
          if (k === 'latestReport') reports.push([`${where}.${k}`, v]);
          else walk(v, `${where}.${k}`);
        }
      }
    };
    walk(state, 'state');
    for (const [where, value] of reports) {
      if (value === null || value === undefined) continue;
      if (typeof value !== 'string' || value === '') {
        errors.push(`${where} deve ser null ou caminho de arquivo`);
        continue;
      }
      const candidates = [path.join(root, value), path.join(root, 'docs', value)];
      if (!candidates.some((p) => existsSync(p))) errors.push(`${where} aponta para arquivo inexistente: ${value}`);
    }
  }
}

let gitOk = true;
try {
  execFileSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: root, stdio: 'ignore' });
} catch {
  gitOk = false;
}
if (!gitOk) {
  console.warn('[check-docs] aviso: git indisponível; checagem de imutabilidade dos relatórios pulada');
} else {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  const files = git('ls-files', '--', 'docs/features/*/reports/*.md')
    .split('\n')
    .filter(Boolean);
  for (const file of files) {
    const commits = git('log', '--format=%H', '--', file).split('\n').filter(Boolean);
    if (commits.length !== 1) {
      errors.push(`${file} aparece em ${commits.length} commits (relatórios são imutáveis: exatamente 1)`);
    }
  }
  console.log(`[check-docs] ${files.length} relatório(s) verificado(s)`);
}

if (errors.length) {
  for (const e of errors) console.error(`[check-docs] ERRO: ${e}`);
  process.exit(1);
}
console.log('[check-docs] OK');
