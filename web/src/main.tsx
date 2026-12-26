import { App } from './App';
import { AppProvider } from './state/app';
import { mount } from './ui/Root';

mount(
  <AppProvider>
    <App />
  </AppProvider>,
);
