import {
  generateTemporaryPassword,
  hashPassword,
  verifyPassword,
} from './password';

describe('Senhas de usuários', (): void => {
  it('verifica a senha original sem armazená-la e utiliza um salt aleatório', async (): Promise<void> => {
    const password: string = 'Senha de teste exclusiva';
    const first: string = await hashPassword(password);
    const second: string = await hashPassword(password);

    expect(first).not.toContain(password);
    expect(first).not.toEqual(second);
    await expect(verifyPassword(password, first)).resolves.toBe(true);
    await expect(verifyPassword(`${password} `, first)).resolves.toBe(false);
    await expect(verifyPassword(password, 'hash inválido')).resolves.toBe(
      false,
    );
  });

  it('gera senhas temporárias individuais, incluindo entropia suficiente para a entrega', (): void => {
    const first: string = generateTemporaryPassword();
    const second: string = generateTemporaryPassword();
    expect(first).toHaveLength(24);
    expect(first).not.toEqual(second);
  });
});
