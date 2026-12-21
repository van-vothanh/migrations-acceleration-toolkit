/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */

// Shared shapes for the lib/ and main-process modules (Node-targeted
// program). renderer.ts compiles under a separate DOM-targeted program and
// does not import this file - see renderer/global.d.ts.

// Mirrors read_cdk_context()/update_cdk_context() in deploy.sh: every value
// MAT's CDK app reads from packages/infra/cdk.context.json, as a string.
export interface DesktopContext {
  hostedZoneId: string;
  hostedZoneName: string;
  domainName: string;
  cognitoUserPoolId: string;
  cognitoUserPoolDomain: string;
  adminUserEmail: string;
  tlsCertificateArn: string;
  instanceClass: string;
  instanceSize: string;
  ebsVolumeSize: string;
  dataStorage: string;
  chatAgent: string;
  chatModel: string;
}

// Where to find the repo, which cdk-runner image to run, and how to reach
// Docker/AWS from the host running the Electron app.
export interface RunnerContext {
  repoRoot: string;
  image: string;
  home: string;
  platform: NodeJS.Platform;
  env: NodeJS.ProcessEnv;
}

export interface CommandResult {
  code: number | null;
  output: string;
}
