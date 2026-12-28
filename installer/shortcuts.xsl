<?xml version="1.0" encoding="utf-8"?>
<!--
  heat 转换（installer\shortcuts.xsl）：
  1. 把主程序 秘境星仪.exe 的 File Id 固定为 MijingXingyiExe，并在其组件内附加
     桌面 / 开始菜单快捷方式（Target 默认指向所在组件的 KeyPath 文件）。
  2. 为 heat 生成的每个子目录补充 RemoveFolder（卸载时清理空目录，避免 ICE64）。
     - 目录内有直接组件：挂到该目录的第一个组件上（默认删除组件所在目录）。
     - 目录内没有直接组件（仅含子目录，如 app\vendor\three\addons）：
       用 RemoveFolder@Directory 挂到其第一个后代组件上。
-->
<xsl:stylesheet version="1.0"
                xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
                xmlns:wix="http://schemas.microsoft.com/wix/2006/wi"
                xmlns="http://schemas.microsoft.com/wix/2006/wi"
                exclude-result-prefixes="wix">
  <xsl:output method="xml" indent="yes" encoding="utf-8" />

  <xsl:template match="@*|node()">
    <xsl:copy>
      <xsl:apply-templates select="@*|node()" />
    </xsl:copy>
  </xsl:template>

  <xsl:template match="wix:File[substring(@Source, string-length(@Source) - string-length('秘境星仪.exe') + 1) = '秘境星仪.exe']">
    <xsl:copy>
      <xsl:for-each select="@*">
        <xsl:choose>
          <xsl:when test="local-name() = 'Id'">
            <xsl:attribute name="Id">MijingXingyiExe</xsl:attribute>
          </xsl:when>
          <xsl:otherwise>
            <xsl:copy />
          </xsl:otherwise>
        </xsl:choose>
      </xsl:for-each>
      <xsl:apply-templates select="node()" />
      <Shortcut Id="DesktopShortcut" Directory="DesktopFolder" Name="秘境星仪"
                WorkingDirectory="INSTALLDIR" Icon="AppIcon" Advertise="no">
        <ShortcutProperty Key="System.AppUserModel.ID" Value="com.mijing.xingyi" />
      </Shortcut>
      <Shortcut Id="StartMenuShortcut" Directory="ProgramMenuFolder" Name="秘境星仪"
                WorkingDirectory="INSTALLDIR" Icon="AppIcon" Advertise="no">
        <ShortcutProperty Key="System.AppUserModel.ID" Value="com.mijing.xingyi" />
      </Shortcut>
    </xsl:copy>
  </xsl:template>

  <xsl:template match="wix:Component">
    <xsl:copy>
      <xsl:apply-templates select="@*|node()" />
      <!-- 组件所属子目录：由该目录的第一个直接组件负责卸载清理 -->
      <xsl:if test="parent::wix:Directory and not(preceding-sibling::wix:Component)">
        <RemoveFolder Id="RemoveDir_{parent::wix:Directory/@Id}" On="uninstall" />
      </xsl:if>
      <!-- 仅含子目录、没有直接组件的祖先目录：挂到其第一个后代组件上（按文档顺序只挂一次） -->
      <xsl:variable name="comp" select="." />
      <xsl:for-each select="ancestor::wix:Directory[not(wix:Component)]">
        <xsl:variable name="dir" select="." />
        <xsl:if test="count($comp/preceding::wix:Component[ancestor::wix:Directory[generate-id() = generate-id($dir)]]) = 0">
          <RemoveFolder Id="RemoveDir_{@Id}" Directory="{@Id}" On="uninstall" />
        </xsl:if>
      </xsl:for-each>
    </xsl:copy>
  </xsl:template>
</xsl:stylesheet>
