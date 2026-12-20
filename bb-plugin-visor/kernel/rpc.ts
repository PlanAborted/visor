// What the panes call: each method of the rpc contract served by the handler a domain returns for it.
import type { BbPluginApi, ExperimentalPluginRpcHandlersWithContext, PluginRpcContract } from "@get-bb/plugin-sdk";

type WithContext<Contract extends PluginRpcContract> = ExperimentalPluginRpcHandlersWithContext<Contract>;

/** One handler per method, taking the call's input alone. */
export type RpcHandlers<Contract extends PluginRpcContract> = {
  [Method in keyof Contract]: (input: Parameters<WithContext<Contract>[Method]>[0]) => ReturnType<WithContext<Contract>[Method]>;
};

/** Serve each method of the contract. bb passes a handler a second argument, the call's context, which never reaches it. */
export function serveRpc<Contract extends PluginRpcContract>(bb: BbPluginApi, contract: Contract, handlers: RpcHandlers<Contract>): void {
  const served = Object.fromEntries(Object.keys(contract).map((method) => [method, (input: unknown) => handlers[method]!(input as never)]));
  bb.rpc.register(contract, served as unknown as WithContext<Contract>);
}
