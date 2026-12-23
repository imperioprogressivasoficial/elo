import { createContext, useContext } from 'react';

/** As abas ficam montadas para a troca ser na hora. A que está fora da tela recebe `false` e para de consultar o servidor. */
export const AbaAtiva = createContext(true);
export const useAtiva = () => useContext(AbaAtiva);
