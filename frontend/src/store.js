import { configureStore } from '@reduxjs/toolkit';
import { invReducer, uiReducer, listsReducer } from './slices';

export const store = configureStore({ reducer: { inv: invReducer, ui: uiReducer, lists: listsReducer } });
