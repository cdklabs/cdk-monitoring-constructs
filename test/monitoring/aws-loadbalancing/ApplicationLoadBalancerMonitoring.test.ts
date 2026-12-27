import { Duration, Stack } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import { InstanceType, IVpc, Vpc } from "aws-cdk-lib/aws-ec2";
import { Repository } from "aws-cdk-lib/aws-ecr";
import {
  Cluster,
  Ec2Service,
  Ec2TaskDefinition,
  EcrImage,
  FargateService,
  FargateTaskDefinition,
} from "aws-cdk-lib/aws-ecs";
import {
  ApplicationLoadBalancer,
  ApplicationTargetGroup,
  IApplicationLoadBalancerTarget,
  TargetType,
} from "aws-cdk-lib/aws-elasticloadbalancingv2";

import {
  AlarmWithAnnotation,
  ApplicationLoadBalancerMonitoring,
  Ec2ServiceMonitoring,
  FargateServiceMonitoring,
  MonitoringFacade,
} from "../../../lib";
import { addMonitoringDashboardsToStack } from "../../utils/SnapshotUtil";
import { TestMonitoringScope } from "../TestMonitoringScope";

// FARGATE SERVICE
// ===============

function createAlb(
  stack: Stack,
  vpc: IVpc,
  target: IApplicationLoadBalancerTarget,
) {
  const applicationLoadBalancer = new ApplicationLoadBalancer(stack, "ALB", {
    vpc: vpc,
  });
  const applicationTargetGroup = applicationLoadBalancer
    .addListener("Listener", { port: 80 })
    .addTargets("Target", { port: 80, targets: [target] });
  return { applicationLoadBalancer, applicationTargetGroup };
}

function importAlb(stack: Stack) {
  const albArn =
    "arn:aws:elasticloadbalancing:us-west-2:123456789012:loadbalancer/app/my-load-balancer/50dc6c495c0c9188";
  const tgArn =
    "arn:aws:elasticloadbalancing:us-west-2:123456789012:targetgroup/my-target-group/50dc6c495c0c9188";
  const applicationLoadBalancer =
    ApplicationLoadBalancer.fromApplicationLoadBalancerAttributes(
      stack,
      "ImportedALB",
      {
        loadBalancerArn: albArn,
        securityGroupId: "sg-abcdefg",
      },
    );
  const applicationTargetGroup =
    ApplicationTargetGroup.fromTargetGroupAttributes(
      stack,
      "ImportedApplicationTargetGroup",
      {
        loadBalancerArns: albArn,
        targetGroupArn: tgArn,
      },
    );
  return { applicationLoadBalancer, applicationTargetGroup };
}

test.each([createAlb, importAlb])(
  "snapshot alb test: no alarms - %#",
  (lbResourcesFactory) => {
    const stack = new Stack();

    const scope = new TestMonitoringScope(stack, "Scope");

    const cluster = new Cluster(stack, "Cluster");
    const image = new EcrImage(
      new Repository(stack, "Repository"),
      "DummyImage",
    );
    const taskDefinition = new FargateTaskDefinition(stack, "TaskDef", {});

    taskDefinition
      .addContainer("Container", { image })
      .addPortMappings({ containerPort: 8080 });

    const fargateService = new FargateService(stack, "Service", {
      cluster,
      taskDefinition,
    });
    const lbResources = lbResourcesFactory(stack, cluster.vpc, fargateService);

    const monitoring = new FargateServiceMonitoring(scope, {
      fargateService,
      loadBalancer: lbResources.applicationLoadBalancer,
      targetGroup: lbResources.applicationTargetGroup,
      alarmFriendlyName: "DummyFargateService",
    });

    addMonitoringDashboardsToStack(stack, monitoring);
    expect(Template.fromStack(stack)).toMatchSnapshot();
  },
);

test.each([createAlb, importAlb])(
  "snapshot alb test: all alarms - %#",
  (lbResourcesFactory) => {
    const stack = new Stack();

    const scope = new TestMonitoringScope(stack, "Scope");

    const cluster = new Cluster(stack, "Cluster");
    const image = new EcrImage(
      new Repository(stack, "Repository"),
      "DummyImage",
    );
    const taskDefinition = new FargateTaskDefinition(stack, "TaskDef", {});

    taskDefinition
      .addContainer("Container", { image })
      .addPortMappings({ containerPort: 8080 });

    const fargateService = new FargateService(stack, "Service", {
      cluster,
      taskDefinition,
    });
    const lbResources = lbResourcesFactory(stack, cluster.vpc, fargateService);

    let numAlarmsCreated = 0;

    const monitoring = new FargateServiceMonitoring(scope, {
      fargateService,
      loadBalancer: lbResources.applicationLoadBalancer,
      targetGroup: lbResources.applicationTargetGroup,
      alarmFriendlyName: "DummyFargateService",
      addHealthyTaskCountAlarm: {
        Warning: {
          minHealthyTasks: 3,
        },
      },
      addUnhealthyTaskCountAlarm: {
        Warning: {
          maxUnhealthyTasks: 3,
        },
      },
      addHealthyTaskPercentAlarm: {
        Warning: {
          minHealthyTaskPercent: 75,
        },
      },
      addRunningTaskCountAlarm: {
        Warning: {
          maxRunningTasks: 5,
        },
      },
      addCpuUsageAlarm: {
        Warning: {
          maxUsagePercent: 80,
        },
      },
      addMemoryUsageAlarm: {
        Warning: {
          maxUsagePercent: 80,
        },
      },
      addMinProcessedBytesAlarm: {
        Warning: {
          minProcessedBytes: 0,
        },
      },
      useCreatedAlarms: {
        consume(alarms: AlarmWithAnnotation[]) {
          numAlarmsCreated = alarms.length;
        },
      },
    });

    addMonitoringDashboardsToStack(stack, monitoring);
    expect(numAlarmsCreated).toStrictEqual(7);
    expect(Template.fromStack(stack)).toMatchSnapshot();
  },
);

// EC2 SERVICE
// ===========

test.each([createAlb, importAlb])(
  "snapshot ec2 alb test: no alarms - %#",
  (lbResourcesFactory) => {
    const stack = new Stack();

    const scope = new TestMonitoringScope(stack, "Scope");

    const cluster = new Cluster(stack, "Cluster");

    const image = new EcrImage(
      new Repository(stack, "Repository"),
      "DummyImage",
    );
    const taskDefinition = new Ec2TaskDefinition(stack, "TaskDef", {});

    taskDefinition
      .addContainer("Container", { image, memoryReservationMiB: 128 })
      .addPortMappings({ containerPort: 8080 });
    cluster.addCapacity("dummy capacity id", {
      instanceType: new InstanceType("dummy ec2 identifier"),
    });

    const ec2Service = new Ec2Service(stack, "Service", {
      cluster,
      taskDefinition,
    });
    const lbResources = lbResourcesFactory(stack, cluster.vpc, ec2Service);

    const monitoring = new Ec2ServiceMonitoring(scope, {
      ec2Service,
      loadBalancer: lbResources.applicationLoadBalancer,
      targetGroup: lbResources.applicationTargetGroup,
      alarmFriendlyName: "DummyEc2Service",
    });

    addMonitoringDashboardsToStack(stack, monitoring);
    expect(Template.fromStack(stack)).toMatchSnapshot();
  },
);

test.each([createAlb, importAlb])(
  "snapshot ec2 alb test: all alarms - %s",
  (lbResourcesFactory) => {
    const stack = new Stack();

    const scope = new TestMonitoringScope(stack, "Scope");

    const cluster = new Cluster(stack, "Cluster");
    const image = new EcrImage(
      new Repository(stack, "Repository"),
      "DummyImage",
    );
    const taskDefinition = new Ec2TaskDefinition(stack, "TaskDef", {});

    taskDefinition
      .addContainer("Container", { image, memoryReservationMiB: 128 })
      .addPortMappings({ containerPort: 8080 });
    cluster.addCapacity("dummy capacity id", {
      instanceType: new InstanceType("dummy ec2 identifier"),
    });

    const ec2Service = new Ec2Service(stack, "Service", {
      cluster,
      taskDefinition,
    });
    const lbResources = lbResourcesFactory(stack, cluster.vpc, ec2Service);

    let numAlarmsCreated = 0;

    const monitoring = new Ec2ServiceMonitoring(scope, {
      ec2Service,
      loadBalancer: lbResources.applicationLoadBalancer,
      targetGroup: lbResources.applicationTargetGroup,
      alarmFriendlyName: "DummyEc2Service",
      addHealthyTaskCountAlarm: {
        Warning: {
          minHealthyTasks: 3,
        },
      },
      addUnhealthyTaskCountAlarm: {
        Warning: {
          maxUnhealthyTasks: 3,
        },
      },
      addRunningTaskCountAlarm: {
        Warning: {
          maxRunningTasks: 5,
        },
      },
      addCpuUsageAlarm: {
        Warning: {
          maxUsagePercent: 80,
        },
      },
      addMemoryUsageAlarm: {
        Warning: {
          maxUsagePercent: 80,
        },
      },
      addMinProcessedBytesAlarm: {
        Warning: {
          minProcessedBytes: 0,
        },
      },
      addHealthyTaskPercentAlarm: {
        Warning: {
          minHealthyTaskPercent: 50,
        },
      },
      useCreatedAlarms: {
        consume(alarms: AlarmWithAnnotation[]) {
          numAlarmsCreated = alarms.length;
        },
      },
    });

    addMonitoringDashboardsToStack(stack, monitoring);
    expect(numAlarmsCreated).toStrictEqual(7);
    expect(Template.fromStack(stack)).toMatchSnapshot();
  },
);

// STANDALONE APPLICATION LOAD BALANCER
// ====================================

function createStandaloneAlb(stack: Stack) {
  const vpc = Vpc.fromVpcAttributes(stack, "Vpc", {
    vpcId: "vpc-12345",
    availabilityZones: ["us-west-2a", "us-west-2b"],
    privateSubnetIds: ["subnet-1", "subnet-2"],
    privateSubnetRouteTableIds: ["rtb-1", "rtb-2"],
  });
  const applicationLoadBalancer = new ApplicationLoadBalancer(stack, "ALB", {
    vpc,
  });
  const applicationTargetGroup = new ApplicationTargetGroup(
    stack,
    "TargetGroup",
    { vpc, port: 80, targetType: TargetType.IP },
  );
  applicationLoadBalancer.addListener("Listener", {
    port: 80,
    defaultTargetGroups: [applicationTargetGroup],
  });
  return { applicationLoadBalancer, applicationTargetGroup };
}

test.each([createStandaloneAlb, importAlb])(
  "snapshot standalone alb test: no alarms - %#",
  (lbResourcesFactory) => {
    const stack = new Stack();
    const scope = new TestMonitoringScope(stack, "Scope");

    const monitoring = new ApplicationLoadBalancerMonitoring(scope, {
      ...lbResourcesFactory(stack),
      alarmFriendlyName: "DummyApplicationLoadBalancer",
    });

    addMonitoringDashboardsToStack(stack, monitoring);
    expect(Template.fromStack(stack)).toMatchSnapshot();
  },
);

test.each([createStandaloneAlb, importAlb])(
  "snapshot standalone alb test: all alarms - %#",
  (lbResourcesFactory) => {
    const stack = new Stack();
    const scope = new TestMonitoringScope(stack, "Scope");

    let numAlarmsCreated = 0;

    const monitoring = new ApplicationLoadBalancerMonitoring(scope, {
      ...lbResourcesFactory(stack),
      alarmFriendlyName: "DummyApplicationLoadBalancer",
      addHealthyTaskCountAlarm: {
        Warning: {
          minHealthyTasks: 3,
        },
      },
      addUnhealthyTaskCountAlarm: {
        Warning: {
          maxUnhealthyTasks: 3,
        },
      },
      addHealthyTaskPercentAlarm: {
        Warning: {
          minHealthyTaskPercent: 75,
        },
      },
      addMinProcessedBytesAlarm: {
        Warning: {
          minProcessedBytes: 1024,
        },
      },
      addElb4XXErrorCountAlarm: {
        Warning: {
          maxErrorCount: 1,
        },
      },
      addElb5XXFaultCountAlarm: {
        Warning: {
          maxErrorCount: 3,
        },
      },
      addTarget4XXErrorCountAlarm: {
        Warning: {
          maxErrorCount: 5,
        },
      },
      addTarget4XXErrorRateAlarm: {
        Warning: {
          maxErrorRate: 6,
        },
      },
      addTarget5XXFaultCountAlarm: {
        Warning: {
          maxErrorCount: 7,
        },
      },
      addTarget5XXFaultRateAlarm: {
        Warning: {
          maxErrorRate: 8,
        },
      },
      addTargetResponseTimeP50Alarm: {
        Warning: {
          maxDuration: Duration.millis(50),
        },
      },
      addTargetResponseTimeP90Alarm: {
        Warning: {
          maxDuration: Duration.millis(90),
        },
      },
      addTargetResponseTimeP99Alarm: {
        Warning: {
          maxDuration: Duration.millis(99),
        },
      },
      useCreatedAlarms: {
        consume(alarms: AlarmWithAnnotation[]) {
          numAlarmsCreated = alarms.length;
        },
      },
    });

    addMonitoringDashboardsToStack(stack, monitoring);
    expect(numAlarmsCreated).toStrictEqual(13);
    expect(Template.fromStack(stack)).toMatchSnapshot();
  },
);

test("standalone alb alarms use load balancer scoped metrics", () => {
  const stack = new Stack();
  const scope = new TestMonitoringScope(stack, "Scope");

  new ApplicationLoadBalancerMonitoring(scope, {
    ...createStandaloneAlb(stack),
    alarmFriendlyName: "DummyApplicationLoadBalancer",
    addElb5XXFaultCountAlarm: { Warning: { maxErrorCount: 10 } },
    addTarget5XXFaultCountAlarm: { Warning: { maxErrorCount: 20 } },
    addTarget5XXFaultRateAlarm: { Warning: { maxErrorRate: 5 } },
    addTargetResponseTimeP90Alarm: {
      Warning: { maxDuration: Duration.seconds(1) },
    },
  });

  const alarms = Object.values(
    Template.fromStack(stack).findResources("AWS::CloudWatch::Alarm"),
  ).map((alarm) => alarm.Properties);
  const findAlarm = (name: string) =>
    alarms.find(({ AlarmName }) => AlarmName.endsWith(`-${name}-Warning`))!;
  const metricStats = (alarm: any) =>
    alarm.Metrics.flatMap((metric: any) => metric.MetricStat ?? []);
  const metricId = (alarm: any, metricName: string) =>
    alarm.Metrics.find(
      (metric: any) => metric.MetricStat?.Metric.MetricName === metricName,
    ).Id;
  const loadBalancerMetricStat = (MetricName: string, Stat: string) => ({
    Metric: {
      Namespace: "AWS/ApplicationELB",
      MetricName,
      Dimensions: [{ Name: "LoadBalancer", Value: expect.anything() }],
    },
    Period: 300,
    Stat,
  });

  expect(alarms).toHaveLength(4);

  const elbCount = findAlarm("Elb5XXFault-Count");
  expect(elbCount.Threshold).toBe(10);
  expect(metricStats(elbCount)).toEqual([
    loadBalancerMetricStat("HTTPCode_ELB_5XX_Count", "Sum"),
  ]);

  const targetCount = findAlarm("Target5XXFault-Count");
  expect(targetCount.Threshold).toBe(20);
  expect(metricStats(targetCount)).toEqual([
    loadBalancerMetricStat("HTTPCode_Target_5XX_Count", "Sum"),
  ]);

  const targetRate = findAlarm("Target5XXFault-Rate");
  const errorsId = metricId(targetRate, "HTTPCode_Target_5XX_Count");
  const requestsId = metricId(targetRate, "RequestCount");
  expect(targetRate.Threshold).toBe(5);
  expect(targetRate.Metrics[0].Expression).toBe(
    `FILL(${errorsId}, 0) / ${requestsId} * 100`,
  );
  expect(metricStats(targetRate)).toEqual([
    loadBalancerMetricStat("HTTPCode_Target_5XX_Count", "Sum"),
    loadBalancerMetricStat("RequestCount", "Sum"),
  ]);

  const latency = findAlarm("TargetResponseTime-P90");
  const latencyId = metricId(latency, "TargetResponseTime");
  expect(latency.Threshold).toBe(1000);
  expect(latency.Metrics[0].Expression).toBe(`${latencyId} * 1000`);
  expect(metricStats(latency)).toEqual([
    loadBalancerMetricStat("TargetResponseTime", "p90"),
  ]);
});

test("monitorApplicationLoadBalancer adds the segment and passes region and account to every metric", () => {
  const stack = new Stack();
  const facade = new MonitoringFacade(stack, "Facade");

  facade.monitorApplicationLoadBalancer({
    ...createStandaloneAlb(stack),
    alarmFriendlyName: "DummyApplicationLoadBalancer",
    region: "eu-central-1",
    account: "111122223333",
  });

  expect(facade.createdMonitorings()).toHaveLength(1);

  const metricRows = facade
    .createdMonitorings()[0]
    .widgets()
    .flatMap((widget) => stack.resolve(widget.toJson()))
    .flatMap((widget: any) => widget.properties.metrics ?? [])
    .filter((row: any[]) => typeof row[0] === "string");

  expect(metricRows.length).toBeGreaterThan(0);
  for (const row of metricRows) {
    expect(row[row.length - 1]).toMatchObject({
      region: "eu-central-1",
      accountId: "111122223333",
    });
  }
});
