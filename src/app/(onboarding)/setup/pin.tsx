import { CreatePin } from '../../../features/security/CreatePin';
import { useSession } from '../../../state/session';

/** Screen 26 · Lock your book (step 4 of 4). */
export default function SetupPin() {
  const finishWithPin = useSession((s) => s.finishWithPin);
  return <CreatePin title="Lock KunguBook" step="pin" onFinish={finishWithPin} />;
}
