"use client";

import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, Plug, BookOpen, Users, Database, BarChart3, Bot } from "lucide-react";
import { IntegrationConnectDialog } from "./integration-connect-dialog";
import { MCPConnectionDialog } from "./mcp-connection-dialog";
import { CanvasConnectionDialog } from "./canvas-connection-dialog";

const TYPE_CONFIG: Record<string, { label: string; icon: typeof Plug; description: string; badge?: string }> = {
  MCP_SERVER: {
    label: "MCP Server (AI Agents)",
    icon: Bot,
    description: "Expose course data to AI assistants like Cursor, Claude Desktop, and custom agents via Model Context Protocol.",
    badge: "New",
  },
  LMS: {
    label: "Learning Management System",
    icon: BookOpen,
    description: "Sync courses, grades, and assignments with Canvas, Blackboard, or Moodle.",
  },
  ROSTER: {
    label: "Roster / SIS",
    icon: Users,
    description: "Auto-enroll students from your student information system.",
  },
  CONTENT: {
    label: "Content Provider",
    icon: BookOpen,
    description: "Import questions and materials from external content sources.",
  },
  ASSESSMENT_BANK: {
    label: "Question Bank",
    icon: Database,
    description: "Connect shared question banks for assessment creation.",
  },
  ANALYTICS: {
    label: "Analytics Export",
    icon: BarChart3,
    description: "Push learning analytics to external dashboards and data warehouses.",
  },
};

interface Props {
  connectedTypes: string[];
}

export function AvailableIntegrations({ connectedTypes }: Props) {
  const [connectType, setConnectType] = useState<string | null>(null);
  const [mcpOpen, setMcpOpen] = useState(false);
  const [canvasOpen, setCanvasOpen] = useState(false);

  return (
    <>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {Object.entries(TYPE_CONFIG).map(([key, config]) => {
          const Icon = config.icon;
          const isConnected = connectedTypes.includes(key);
          return (
            <Card key={key} className={isConnected ? "opacity-60" : ""}>
              <CardContent className="py-5">
                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-zinc-100 dark:bg-zinc-800">
                    <Icon className="h-5 w-5 text-zinc-600" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-2">
                        <h3 className="font-medium text-sm">{config.label}</h3>
                        {config.badge && (
                          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
                            {config.badge}
                          </Badge>
                        )}
                      </div>
                      {isConnected ? (
                        <Badge variant="secondary" className="text-xs">Connected</Badge>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (key === "MCP_SERVER") setMcpOpen(true);
                            else if (key === "LMS") setCanvasOpen(true);
                            else setConnectType(key);
                          }}
                        >
                          <Plus className="mr-1.5 h-3.5 w-3.5" />
                          {key === "MCP_SERVER" ? "Set up" : "Connect"}
                        </Button>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">{config.description}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {connectType && (
        <IntegrationConnectDialog
          type={connectType}
          name={TYPE_CONFIG[connectType]?.label ?? connectType}
          open={!!connectType}
          onOpenChange={(open) => { if (!open) setConnectType(null); }}
        />
      )}

      <MCPConnectionDialog
        open={mcpOpen}
        onOpenChange={setMcpOpen}
      />

      <CanvasConnectionDialog
        open={canvasOpen}
        onOpenChange={setCanvasOpen}
      />
    </>
  );
}
