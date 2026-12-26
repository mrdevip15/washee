import { mount } from '../ui/Root';
import { CustomerApp } from './App';
import { CustomerProvider } from './state';

mount(
  <CustomerProvider>
    <CustomerApp />
  </CustomerProvider>,
);
