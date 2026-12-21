'use strict';
// Simula o Node 16 REMOVENDO as APIs que só existem em versões mais novas (se o código as usar, falha aqui).
// Não substitui um teste real em Node 16 (GitHub Actions), mas apanha o erro mais comum: usar API recente.
['http','https','net','tls','zlib','crypto','fs','path','os','url','stream','events','assert','child_process','readline','util','buffer','node:sqlite'].forEach(m => { try { require(m); } catch (e) { } });
const del = (o, k) => { try { delete o[k]; } catch (e) { } };
['findLast', 'findLastIndex', 'toSorted', 'toReversed', 'toSpliced', 'with', 'group', 'groupToMap'].forEach(k => del(Array.prototype, k));
['groupBy'].forEach(k => { del(Object, k); del(Map, k); }); del(Promise, 'withResolvers'); del(Array, 'fromAsync');
del(globalThis, 'structuredClone'); del(globalThis, 'fetch'); del(AbortSignal, 'timeout'); del(AbortSignal, 'any');
['isWellFormed', 'toWellFormed'].forEach(k => del(String.prototype, k));
['union', 'intersection', 'difference', 'symmetricDifference', 'isSubsetOf', 'isSupersetOf', 'isDisjointFrom'].forEach(k => del(Set.prototype, k));
del(Array.prototype, 'toSorted'); del(Uint8Array.prototype, 'toReversed');
