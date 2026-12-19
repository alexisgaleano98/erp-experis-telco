import { describe, expect, test, vi } from 'vitest';
vi.mock('../lib/supabase/admin', () => ({ supabaseAdmin: () => ({}) }));
import { avisoPedido } from '../lib/push';

const it = (descripcion: string, cant: number, listo: boolean, talle: string | null = null) => ({ descripcion, talle, cantidad_autorizada: cant, listo, entregado: false });

describe('avisos de pedidos al celular', () => {
  test('listo para retirar', () => {
    const a = avisoPedido('SOL-0004', 'lista_para_retirar', [it('Botín punta plástica', 1, true, '39')], null)!;
    expect(a.titulo).toBe('Pedido SOL-0004 listo para retirar');
    expect(a.cuerpo).toContain('Botín punta plástica (39)');
  });
  test('autorizado con una parte en compra', () => {
    const a = avisoPedido('SOL-0005', 'en_compra', [it('Guantes moteados', 2, true), it('Arnés', 1, false)], null)!;
    expect(a.titulo).toBe('Pedido SOL-0005 autorizado');
    expect(a.cuerpo).toContain('Para retirar: Guantes moteados');
    expect(a.cuerpo).toContain('Va a compra: Arnés');
  });
  test('rechazado con motivo', () => {
    expect(avisoPedido('SOL-0006', 'rechazada', [], 'Ya se entregó la semana pasada')!.cuerpo).toBe('Motivo: Ya se entregó la semana pasada');
  });
  test('al entregar en el depósito no se avisa', () => {
    expect(avisoPedido('SOL-0007', 'entregada', [], null)).toBeNull();
  });
});
