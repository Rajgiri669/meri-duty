// Must come first: it registers the background zone-tracking task. Android can start the app
// in the background (no screen) just to deliver a GPS reading, and the task has to exist by then.
import './src/tracking/task';

import { registerRootComponent } from 'expo';

import App from './App';

registerRootComponent(App);
