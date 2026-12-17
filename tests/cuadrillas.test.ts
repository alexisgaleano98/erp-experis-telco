import { describe, expect, test } from 'vitest';
import { estadoDe, revisarComposicion } from '../lib/cuadrillas';

const m = (cargo: string, i = cargo, tel: string | null = '5491100000000') => ({ id: i, cargo, telefono_whatsapp: tel });
const sinBloq = new Map<string, boolean>();

describe('composición de cuadrillas', () => {
  test('SWAP completa: TL + torrista + installer', () => {
    expect(estadoDe([m('T. Leader'), m('Torrista'), m('Installer')], sinBloq, 'SWAP')).toEqual({ tono: 'ok', texto: 'Completa' });
  });
  test('SWAP sin installer avisa qué falta', () => {
    expect(estadoDe([m('T. Leader'), m('Torrista')], sinBloq, 'SWAP').texto).toBe('Falta installer');
    expect(estadoDe([m('T. Leader')], sinBloq, 'swap').texto).toBe('Falta torrista y installer');
  });
  test('TSS completa: TL + torrista; un chofer de más se marca', () => {
    expect(estadoDe([m('T. Leader'), m('Torrista')], sinBloq, 'TSS').texto).toBe('Completa');
    expect(estadoDe([m('T. Leader'), m('Torrista'), m('Chofer')], sinBloq, 'TSS').texto).toBe('Sobra chofer');
  });
  test('sin team leader y doc. vencida pesan más que la composición', () => {
    expect(estadoDe([m('Torrista')], sinBloq, 'TSS').texto).toBe('Sin team leader');
    expect(estadoDe([m('T. Leader'), m('Torrista', 'x')], new Map([['x', true]]), 'SWAP').texto).toBe('1 con doc. vencida');
  });
  test('proyecto sin regla: solo controla TL y documentación', () => {
    expect(revisarComposicion([m('T. Leader')], 'OTRO')).toBeNull();
    expect(estadoDe([m('T. Leader')], sinBloq, 'OTRO').texto).toBe('En orden');
  });
});
